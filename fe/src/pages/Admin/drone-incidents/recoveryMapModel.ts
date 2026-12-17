import type {
  DroneParcelIncident,
  DroneRecoveryOffer,
  DroneRecoveryTrackPoint,
} from "~/stores/apis/admin/droneIncidents";
import type { TechnicianPresenceResponse } from "~/stores/apis/admin/lockerOps";

const ASSIGNABLE_STATUSES = new Set(["OPEN", "AWAITING_ASSIGNMENT", "OFFERED", "ASSIGNED"]);

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthR = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthR * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type RecoveryMapMode = "DISPATCH" | "TRACKING" | "REVIEW";

export interface IncidentCandidateTech {
  id: number;
  fullName: string;
  phoneNumber?: string | null;
  email?: string | null;
  role: "LOCKER_TECHNICIAN" | "DRONE_TECHNICIAN";
  roleLabel: string;
  onDuty: boolean;
  lockerName?: string;
  lockerCode?: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM?: number | null;
  deviceInfo?: string | null;
  lastLocatedAt?: string | null;
  distanceKm: number | null;
  imageUrl?: string | null;
  offerStatus?: string | null;
  /** Nguồn toạ độ đang hiển thị: LIVE (GPS hiện tại), TRACK (lịch sử đã lưu), SNAPSHOT (lúc báo/nhận), LOCKER. */
  coordSource?: "LIVE" | "TRACK" | "SNAPSHOT" | "LOCKER" | null;
}

export interface IncidentUserRecord {
  id: number;
  fullName?: string;
  name?: string;
  phoneNumber?: string | null;
  email?: string | null;
  status?: string;
  roles?: string[];
  imageUrl?: string | null;
}

export interface TechLockerLocation {
  name: string;
  code: string;
  lat: number;
  lng: number;
}

const DRONE_TECH_ROLES = new Set(["DRONE_TECHNICIAN", "ROLE_DRONE_TECHNICIAN", "MAINTENANCE"]);
const LOCKER_TECH_ROLES = new Set(["LOCKER_TECHNICIAN", "ROLE_LOCKER_TECHNICIAN", "TECHNICIAN"]);
const ACTIVE_TRACKING_STATUSES = new Set(["ACCEPTED", "SEARCHING"]);

/**
 * Xác định chế độ hiển thị bản đồ theo tiến độ thu hồi:
 * - DISPATCH: còn gán/đổi KTV được (OPEN, AWAITING_ASSIGNMENT, OFFERED, ASSIGNED)
 * - TRACKING: KTV đã nhận việc / đang tìm kiếm trên thực địa (ACCEPTED, SEARCHING)
 * - REVIEW: đã nộp kết quả / xác minh / bàn giao Hub / đóng — giữ bản đồ để xem lại toàn bộ quá trình
 */
export function getRecoveryMapMode(recoveryStatus: string | null | undefined): RecoveryMapMode {
  if (ASSIGNABLE_STATUSES.has(recoveryStatus ?? "")) return "DISPATCH";
  if (ACTIVE_TRACKING_STATUSES.has(recoveryStatus ?? "")) return "TRACKING";
  return "REVIEW";
}

function validCoord(lat: number | null | undefined, lng: number | null | undefined): lat is number {
  return (
    lat != null &&
    lng != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
  );
}

/**
 * Tổng hợp danh sách KTV hiển thị trên bản đồ:
 * - Trong ca trực (onDuty === true) để điều phối khi chưa có người nhận.
 * - Luôn giữ KTV đã được phân công / đã nhận (CLAIMED) hoặc từng được hệ thống báo việc (recoveryOffers),
 *   kể cả khi hết ca (onDuty === false) để xem lại quá trình sau khi sự cố đóng.
 */
export function buildIncidentTechnicians(params: {
  incident: Pick<
    DroneParcelIncident,
    | "recoveryStatus"
    | "recoveryAssignedToUserId"
    | "recoveryTechnicianName"
    | "recoveryTechnicianPhone"
    | "recoveryTechnicianRole"
    | "recoveryOffers"
    | "recoveryTrackPoints"
    | "dropLatitude"
    | "dropLongitude"
    | "recoveredLatitude"
    | "recoveredLongitude"
  >;
  users: IncidentUserRecord[];
  presenceByUserId: Map<number, TechnicianPresenceResponse>;
  lockerByTechId: Map<number, TechLockerLocation>;
  labels: {
    droneRole: string;
    lockerRole: string;
    fallbackName: (id: number) => string;
  };
}): IncidentCandidateTech[] {
  const { incident, users, presenceByUserId, lockerByTechId, labels } = params;
  const mode = getRecoveryMapMode(incident.recoveryStatus);
  const assignedId = incident.recoveryAssignedToUserId ?? null;
  const offersByTechId = new Map<number, DroneRecoveryOffer>();
  for (const offer of incident.recoveryOffers ?? []) {
    offersByTechId.set(offer.technicianId, offer);
  }
  const latestTrackByTechId = new Map<number, DroneRecoveryTrackPoint>();
  for (const pt of incident.recoveryTrackPoints ?? []) {
    if (validCoord(pt.latitude, pt.longitude)) {
      latestTrackByTechId.set(pt.technicianId, pt);
    }
  }

  const dropLat = incident.dropLatitude ?? null;
  const dropLng = incident.dropLongitude ?? null;
  const seenIds = new Set<number>();
  const techs: IncidentCandidateTech[] = [];

  const pushTech = (raw: {
    id: number;
    fullName: string;
    phoneNumber?: string | null;
    email?: string | null;
    role: "LOCKER_TECHNICIAN" | "DRONE_TECHNICIAN";
    imageUrl?: string | null;
  }) => {
    seenIds.add(raw.id);
    const presence = presenceByUserId.get(raw.id);
    const offer = offersByTechId.get(raw.id);
    const track = latestTrackByTechId.get(raw.id);
    const locker = lockerByTechId.get(raw.id);

    const hasLive = validCoord(presence?.latitude, presence?.longitude);
    const hasTrack = track != null && validCoord(track.latitude, track.longitude);
    const hasClaimedSnapshot = offer != null && validCoord(offer.claimedLatitude, offer.claimedLongitude);
    const hasOfferedSnapshot = offer != null && validCoord(offer.offeredLatitude, offer.offeredLongitude);

    let lat: number | null = null;
    let lng: number | null = null;
    let coordSource: IncidentCandidateTech["coordSource"] = null;
    let lastLocatedAt: string | null = presence?.lastLocatedAt ?? null;
    let accuracyM: number | null = presence?.accuracyM ?? null;

    if (mode === "REVIEW") {
      // Xem lại quá trình: ưu tiên toạ độ đã lưu trong hành trình / lúc nhận việc / lúc gửi kết quả.
      if (hasTrack) {
        lat = track!.latitude;
        lng = track!.longitude;
        lastLocatedAt = track!.recordedAt;
        accuracyM = track!.accuracyM ?? null;
        coordSource = "TRACK";
      } else if (
        raw.id === assignedId &&
        validCoord(incident.recoveredLatitude, incident.recoveredLongitude)
      ) {
        lat = incident.recoveredLatitude!;
        lng = incident.recoveredLongitude!;
        coordSource = "TRACK";
      } else if (hasClaimedSnapshot) {
        lat = offer!.claimedLatitude!;
        lng = offer!.claimedLongitude!;
        lastLocatedAt = offer!.respondedAt ?? offer!.offeredAt;
        coordSource = "SNAPSHOT";
      } else if (hasOfferedSnapshot) {
        lat = offer!.offeredLatitude!;
        lng = offer!.offeredLongitude!;
        lastLocatedAt = offer!.offeredAt;
        coordSource = "SNAPSHOT";
      } else if (hasLive) {
        lat = Number(presence!.latitude);
        lng = Number(presence!.longitude);
        coordSource = "LIVE";
      }
    } else {
      // Đang điều phối hoặc tracking realtime: ưu tiên GPS trực tiếp, fallback sang track/offer/locker.
      if (hasLive) {
        lat = Number(presence!.latitude);
        lng = Number(presence!.longitude);
        coordSource = "LIVE";
      } else if (hasTrack) {
        lat = track!.latitude;
        lng = track!.longitude;
        lastLocatedAt = track!.recordedAt;
        accuracyM = track!.accuracyM ?? null;
        coordSource = "TRACK";
      } else if (hasClaimedSnapshot) {
        lat = offer!.claimedLatitude!;
        lng = offer!.claimedLongitude!;
        lastLocatedAt = offer!.respondedAt ?? offer!.offeredAt;
        coordSource = "SNAPSHOT";
      } else if (hasOfferedSnapshot) {
        lat = offer!.offeredLatitude!;
        lng = offer!.offeredLongitude!;
        lastLocatedAt = offer!.offeredAt;
        coordSource = "SNAPSHOT";
      }
    }

    if ((lat == null || lng == null) && locker && validCoord(locker.lat, locker.lng)) {
      lat = locker.lat;
      lng = locker.lng;
      coordSource = "LOCKER";
    }

    let dist: number | null = null;
    if (lat != null && lng != null && dropLat != null && dropLng != null) {
      dist = distanceKm(dropLat, dropLng, lat, lng);
    } else if (offer?.distanceM != null) {
      dist = offer.distanceM / 1000;
    }

    techs.push({
      id: raw.id,
      fullName: raw.fullName,
      phoneNumber: raw.phoneNumber ?? null,
      email: raw.email ?? null,
      role: raw.role,
      roleLabel: raw.role === "DRONE_TECHNICIAN" ? labels.droneRole : labels.lockerRole,
      onDuty: presence?.onDuty === true,
      lockerName: locker?.name,
      lockerCode: locker?.code,
      latitude: lat,
      longitude: lng,
      accuracyM,
      deviceInfo: presence?.deviceInfo ?? null,
      lastLocatedAt,
      distanceKm: dist,
      imageUrl: raw.imageUrl ?? offer?.technicianImageUrl ?? null,
      offerStatus: offer?.status ?? null,
      coordSource,
    });
  };

  for (const u of users) {
    const roles = u.roles ?? [];
    const isDrone = roles.some((r) => DRONE_TECH_ROLES.has(r));
    const isLocker = roles.some((r) => LOCKER_TECH_ROLES.has(r));
    const isInvolved =
      u.id === assignedId || offersByTechId.has(u.id) || latestTrackByTechId.has(u.id);

    if (!isInvolved) {
      if (u.status && u.status !== "ACTIVE") continue;
      if (!isDrone && !isLocker) continue;
      const presence = presenceByUserId.get(u.id);
      if (presence?.onDuty !== true) continue;
    } else if (!isDrone && !isLocker) {
      // KTV liên quan sự cố (vd tài khoản đổi role/tạm khóa sau này) vẫn giữ để xem lại lịch sử.
      const fallbackRole =
        incident.recoveryTechnicianRole === "DRONE_TECHNICIAN" ||
        offersByTechId.get(u.id)?.technicianType === "DRONE_TECHNICIAN"
          ? "DRONE_TECHNICIAN"
          : "LOCKER_TECHNICIAN";
      const presence = presenceByUserId.get(u.id);
      pushTech({
        id: u.id,
        fullName:
          u.fullName ||
          u.name ||
          presence?.userName ||
          offersByTechId.get(u.id)?.technicianName ||
          labels.fallbackName(u.id),
        phoneNumber: u.phoneNumber ?? (u.id === assignedId ? incident.recoveryTechnicianPhone : null),
        email: u.email,
        role: fallbackRole,
        imageUrl: u.imageUrl,
      });
      continue;
    }

    const presence = presenceByUserId.get(u.id);
    pushTech({
      id: u.id,
      fullName:
        u.fullName ||
        u.name ||
        presence?.userName ||
        offersByTechId.get(u.id)?.technicianName ||
        labels.fallbackName(u.id),
      phoneNumber: u.phoneNumber ?? (u.id === assignedId ? incident.recoveryTechnicianPhone : null),
      email: u.email,
      role: isDrone ? "DRONE_TECHNICIAN" : "LOCKER_TECHNICIAN",
      imageUrl: u.imageUrl,
    });
  }

  // Fallback nếu user list chưa kịp tải hoặc user đã bị ẩn khỏi directory: vẫn dựng từ offer / incident.
  for (const offer of incident.recoveryOffers ?? []) {
    if (seenIds.has(offer.technicianId)) continue;
    pushTech({
      id: offer.technicianId,
      fullName: offer.technicianName || labels.fallbackName(offer.technicianId),
      phoneNumber: offer.technicianId === assignedId ? incident.recoveryTechnicianPhone : null,
      role: offer.technicianType === "DRONE_TECHNICIAN" ? "DRONE_TECHNICIAN" : "LOCKER_TECHNICIAN",
      imageUrl: offer.technicianImageUrl,
    });
  }

  if (assignedId != null && !seenIds.has(assignedId)) {
    pushTech({
      id: assignedId,
      fullName: incident.recoveryTechnicianName || labels.fallbackName(assignedId),
      phoneNumber: incident.recoveryTechnicianPhone ?? null,
      role:
        incident.recoveryTechnicianRole === "DRONE_TECHNICIAN"
          ? "DRONE_TECHNICIAN"
          : "LOCKER_TECHNICIAN",
    });
  }

  const offerRank = (tech: IncidentCandidateTech) => {
    if (tech.id === assignedId || tech.offerStatus === "CLAIMED") return 0;
    if (tech.offerStatus === "OFFERED") return 1;
    if (tech.offerStatus === "WITHDRAWN") return 2;
    return 3;
  };

  return techs.sort((a, b) => {
    if (mode !== "DISPATCH") {
      const rankDiff = offerRank(a) - offerRank(b);
      if (rankDiff !== 0) return rankDiff;
    }
    if (a.distanceKm == null && b.distanceKm == null) return 0;
    if (a.distanceKm == null) return 1;
    if (b.distanceKm == null) return -1;
    return a.distanceKm - b.distanceKm;
  });
}

/**
 * Lọc danh sách hiển thị trên bản đồ / sidebar; luôn giữ KTV đang phụ trách sự cố khi đã chọn/nhận việc.
 */
export function filterIncidentTechnicians(params: {
  techs: IncidentCandidateTech[];
  assignedTechId: number | null | undefined;
  dutyFilter: "ALL" | "ON_DUTY";
  radiusKm: number;
  searchQuery: string;
}): IncidentCandidateTech[] {
  const { techs, assignedTechId, dutyFilter, radiusKm, searchQuery } = params;
  const q = searchQuery.trim().toLowerCase();

  return techs.filter((tech) => {
    const isAssignedOrClaimed =
      (assignedTechId != null && tech.id === assignedTechId) || tech.offerStatus === "CLAIMED";

    if (dutyFilter === "ON_DUTY" && !tech.onDuty && !isAssignedOrClaimed) return false;

    if (q) {
      const matchName = tech.fullName.toLowerCase().includes(q);
      const matchPhone = tech.phoneNumber?.toLowerCase().includes(q);
      const matchLocker = tech.lockerName?.toLowerCase().includes(q);
      const matchLocation = tech.deviceInfo?.toLowerCase().includes(q);
      if (!matchName && !matchPhone && !matchLocker && !matchLocation) return false;
    }

    if (radiusKm > 0 && !isAssignedOrClaimed) {
      if (tech.distanceKm == null) return false;
      return tech.distanceKm <= radiusKm;
    }

    return true;
  });
}

export interface RecoveryTrackWaypoint {
  latitude: number;
  longitude: number;
  source: string;
  recoveryStatus: string;
  recordedAt: string;
  accuracyM?: number | null;
}

/**
 * Ghép hành trình GPS đã lưu từ server với toạ độ live hiện tại (nếu đang tracking)
 * và loại bỏ điểm trùng liên tiếp để vẽ polyline rõ ràng trên Leaflet.
 */
export function buildRecoveryTrackPath(params: {
  trackPoints: DroneRecoveryTrackPoint[] | undefined;
  liveCoord?: { latitude: number; longitude: number; recordedAt?: string | null; accuracyM?: number | null } | null;
  mode: RecoveryMapMode;
  recoveryStatus: string | null | undefined;
}): RecoveryTrackWaypoint[] {
  const { trackPoints, liveCoord, mode, recoveryStatus } = params;
  const points: RecoveryTrackWaypoint[] = [];

  const pushUnique = (pt: RecoveryTrackWaypoint) => {
    if (!validCoord(pt.latitude, pt.longitude)) return;
    const prev = points[points.length - 1];
    if (
      prev &&
      Math.abs(prev.latitude - pt.latitude) < 1e-6 &&
      Math.abs(prev.longitude - pt.longitude) < 1e-6
    ) {
      return;
    }
    points.push(pt);
  };

  for (const tp of trackPoints ?? []) {
    pushUnique({
      latitude: tp.latitude,
      longitude: tp.longitude,
      source: tp.source,
      recoveryStatus: tp.recoveryStatus,
      recordedAt: tp.recordedAt,
      accuracyM: tp.accuracyM,
    });
  }

  if (mode === "TRACKING" && liveCoord && validCoord(liveCoord.latitude, liveCoord.longitude)) {
    pushUnique({
      latitude: liveCoord.latitude,
      longitude: liveCoord.longitude,
      source: "LIVE",
      recoveryStatus: recoveryStatus ?? "SEARCHING",
      recordedAt: liveCoord.recordedAt ?? new Date().toISOString(),
      accuracyM: liveCoord.accuracyM,
    });
  }

  return points;
}

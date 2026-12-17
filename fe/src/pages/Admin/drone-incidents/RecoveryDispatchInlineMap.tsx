import { useEffect, useMemo, useRef, useState } from "react";
import { BaseTileLayer } from "~/components/shared/map/BaseTileLayer";
import { MapExpandButton } from "~/components/shared/map/MapExpandButton";
import { AppLoading } from "~/components/ui/app-loading";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  Tooltip,
  useMap,
} from "react-leaflet";
import {
  AlertTriangle,
  Building2,
  Check,
  Crosshair,
  History,
  Loader2,
  MapPin,
  Maximize2,
  Navigation,
  Drone as DroneIcon,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  UserCheck,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Trans, useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  useAssignDroneRecoveryMutation,
  type DroneParcelIncident,
} from "~/stores/apis/admin/droneIncidents";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import { useGetAllLockersQuery } from "~/stores/apis/admin/lockers";
import {
  useGetTechnicianPresencesQuery,
  type TechnicianPresenceResponse,
} from "~/stores/apis/admin/lockerOps";
import { useWebSocket } from "~/hooks/useWebSocket";
import { formatDateTime } from "~/lib/datetime";
import { distanceKm, kmLabel } from "../drone-orders/journey";
import { canAssignRecovery, isDroneStalled, recoveryOfferStatusLabel } from "./incident-labels";
import { RadarSweep } from "./RadarSweep";
import {
  buildIncidentTechnicians,
  buildRecoveryTrackPath,
  filterIncidentTechnicians,
  getRecoveryMapMode,
  type IncidentCandidateTech,
  type IncidentUserRecord,
  type RecoveryTrackWaypoint,
  type TechLockerLocation,
} from "./recoveryMapModel";
import {
  createTechAvatarIcon,
  defaultRadiusKm,
  radiusOptions,
} from "./techAvatarMarker";

export type CandidateTech = IncidentCandidateTech;

const RADIUS_OPTIONS = [1, 2, 3, 5, 10, 0] as const;

const DROP_PIN_ICON = L.divIcon({
  className: "",
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  popupAnchor: [0, -24],
  html: `
    <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;width:44px;height:44px;border-radius:9999px;background:rgba(239,68,68,0.35);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>
      <div style="width:36px;height:36px;border-radius:9999px;background:#dc2626;border:3px solid #ffffff;box-shadow:0 3px 12px rgba(220,38,38,0.65);color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:18px;">
        🚨
      </div>
    </div>
  `,
});

const RECOVERED_PIN_ICON = L.divIcon({
  className: "",
  iconSize: [38, 38],
  iconAnchor: [19, 19],
  popupAnchor: [0, -20],
  html: `
    <div style="width:34px;height:34px;border-radius:9999px;background:#059669;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(5,150,105,0.55);color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;">
      ✓
    </div>
  `,
});

const STATION_PIN_ICON = L.divIcon({
  className: "",
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18],
  html: `
    <div style="width:34px;height:34px;border-radius:9999px;background:#4f46e5;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(79,70,229,0.55);color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:15px;">
      🏢
    </div>
  `,
});

// Component điều khiển tự động canh chỉnh góc nhìn bản đồ khi mở / đổi trạng thái / bấm Fit
function MapAutoBounds({
  incidentKey,
  dropLat,
  dropLng,
  techs,
  extraPoints,
  triggerFit,
}: {
  incidentKey: string;
  dropLat: number;
  dropLng: number;
  techs: CandidateTech[];
  extraPoints: [number, number][];
  triggerFit: number;
}) {
  const map = useMap();
  const techsRef = useRef(techs);
  const extraRef = useRef(extraPoints);
  techsRef.current = techs;
  extraRef.current = extraPoints;

  const techSignature = useMemo(
    () => techs.map((t) => `${t.id}:${t.latitude != null}`).join(","),
    [techs],
  );
  const extraCount = extraPoints.length;

  useEffect(() => {
    const points: [number, number][] = [[dropLat, dropLng], ...extraRef.current];
    for (const t of techsRef.current) {
      if (t.latitude != null && t.longitude != null) {
        points.push([t.latitude, t.longitude]);
      }
    }

    if (points.length > 1) {
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
    } else {
      map.setView([dropLat, dropLng], 15);
    }
  }, [map, incidentKey, dropLat, dropLng, techSignature, extraCount, triggerFit]);

  return null;
}

interface RecoveryDispatchInlineMapProps {
  incident: DroneParcelIncident;
  onAssigned?: () => void;
}

export function RecoveryDispatchInlineMap({
  incident,
  onAssigned,
}: RecoveryDispatchInlineMapProps) {
  const { t } = useTranslation();
  const incidentRadiusKm = defaultRadiusKm(incident.recoveryOfferRadiusM);
  const [radiusKm, setRadiusKm] = useState<number>(incidentRadiusKm);
  const radiusChoices = useMemo(
    () => radiusOptions(RADIUS_OPTIONS, incidentRadiusKm),
    [incidentRadiusKm],
  );
  const offerByTechId = useMemo(() => {
    const map = new Map<number, string>();
    for (const offer of incident.recoveryOffers ?? []) {
      map.set(offer.technicianId, offer.status);
    }
    return map;
  }, [incident.recoveryOffers]);
  const [dutyFilter] = useState<"ALL" | "ON_DUTY">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTechId, setSelectedTechId] = useState<number | null>(
    incident.recoveryAssignedToUserId ?? null,
  );
  const [fitTrigger, setFitTrigger] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [assign, assignState] = useAssignDroneRecoveryMutation();

  // 1. Tọa độ điểm rơi sự cố
  const dropLat = incident.dropLatitude ?? 10.84159;
  const dropLng = incident.dropLongitude ?? 106.81024;

  // 2. Fetch danh sách người dùng (User profile)
  const { data: usersData, isLoading: usersLoading } = useGetAllUsersQuery({
    page: 0,
    size: 1000,
  });

  // 3. Fetch danh sách tủ (để lấy tên tủ và toạ độ dự phòng của KTV Kiosk)
  const { data: lockersData } = useGetAllLockersQuery({ page: 0, size: 1000 });

  // 4. Fetch toạ độ GPS thực tế & ca trực của tất cả KTV từ lockerOps
  const {
    data: presencesData,
    isLoading: presencesLoading,
    refetch: refetchPresences,
  } = useGetTechnicianPresencesQuery(
    { all: true },
    { pollingInterval: 10_000 },
  );

  // 5. Kết nối WebSocket đồng bộ realtime toạ độ GPS khi KTV di chuyển
  const [realtimePresences, setRealtimePresences] = useState<
    Record<number, TechnicianPresenceResponse>
  >({});
  const { subscribe } = useWebSocket({ autoConnect: true });

  useEffect(() => {
    if (!subscribe) return;
    const handlePresenceMessage = (msg: any) => {
      if (!msg) return;
      const userId = Number(msg.userId);
      if (!userId || isNaN(userId)) return;

      const nextOnDuty = msg.onDuty === true || msg.onDuty === "true";
      setRealtimePresences((prev) => ({
        ...prev,
        [userId]: {
          ...(prev[userId] || {}),
          userId,
          userName: msg.userName ?? prev[userId]?.userName,
          technicianType: msg.technicianType ?? prev[userId]?.technicianType,
          onDuty: nextOnDuty,
          latitude:
            msg.latitude != null
              ? Number(msg.latitude)
              : prev[userId]?.latitude ?? null,
          longitude:
            msg.longitude != null
              ? Number(msg.longitude)
              : prev[userId]?.longitude ?? null,
          accuracyM:
            msg.accuracyM != null
              ? Number(msg.accuracyM)
              : prev[userId]?.accuracyM ?? null,
          deviceInfo: msg.deviceInfo ?? prev[userId]?.deviceInfo,
          lastLocatedAt:
            msg.lastLocatedAt ??
            prev[userId]?.lastLocatedAt ??
            new Date().toISOString(),
        },
      }));
      refetchPresences();
    };

    const subPresence = subscribe<any>(
      "/topic/technicians/presence",
      handlePresenceMessage,
    );
    const subNotif = subscribe<any>("/topic/notifications", (msg) => {
      if (
        msg?.type === "technician.presence.updated" ||
        msg?.type === "TECHNICIAN_PRESENCE_UPDATED"
      ) {
        handlePresenceMessage(msg);
      }
    });

    return () => {
      subPresence?.unsubscribe();
      subNotif?.unsubscribe();
    };
  }, [subscribe, refetchPresences]);

  // 6. Tổng hợp map presence theo userId
  const presenceByUserId = useMemo(() => {
    const map = new Map<number, TechnicianPresenceResponse>();
    const list = presencesData?.data ?? [];
    for (const p of list) {
      map.set(p.userId, p);
    }
    for (const [userIdStr, p] of Object.entries(realtimePresences)) {
      const id = Number(userIdStr);
      const existing = map.get(id);
      map.set(id, existing ? { ...existing, ...p } : p);
    }
    return map;
  }, [presencesData, realtimePresences]);

  // 7. Map tủ phụ trách theo KTV Kiosk
  const lockerByTechId = useMemo(() => {
    const map = new Map<number, TechLockerLocation>();
    const lockers = lockersData?.data?.content ?? [];
    for (const locker of lockers) {
      if (
        locker.assignedTechnicianId != null &&
        locker.latitude != null &&
        locker.longitude != null
      ) {
        map.set(locker.assignedTechnicianId, {
          name: locker.name,
          code: locker.code,
          lat: locker.latitude,
          lng: locker.longitude,
        });
      }
    }
    return map;
  }, [lockersData]);

  const mapMode = getRecoveryMapMode(incident.recoveryStatus);
  const canAssign = canAssignRecovery(incident.recoveryStatus);
  const isTrackingLive = mapMode === "TRACKING";
  const isReviewMode = mapMode === "REVIEW";

  // 8. Tổng hợp danh sách KTV (trong ca trực + KTV đã nhận/được báo việc để không bị mất khi xem lại)
  const candidateTechs: CandidateTech[] = useMemo(() => {
    const raw = usersData?.data as unknown;
    const userList: IncidentUserRecord[] = Array.isArray(raw)
      ? raw
      : ((raw as { content?: IncidentUserRecord[] } | undefined)?.content ?? []);

    return buildIncidentTechnicians({
      incident,
      users: userList,
      presenceByUserId,
      lockerByTechId,
      labels: {
        droneRole: t("admin.maintenance.specialty.droneShort"),
        lockerRole: t("admin.maintenance.specialty.kioskShort"),
        fallbackName: (techId) =>
          t("admin.droneIncidents.actions.techFallback", { id: techId }),
      },
    });
  }, [usersData, presenceByUserId, lockerByTechId, incident, t]);

  // 9. Lọc theo bán kính R & từ khóa (luôn giữ KTV đang phụ trách khi đã nhận/gán)
  const visibleTechs = useMemo(
    () =>
      filterIncidentTechnicians({
        techs: candidateTechs,
        assignedTechId: incident.recoveryAssignedToUserId,
        dutyFilter,
        radiusKm,
        searchQuery,
      }),
    [candidateTechs, incident.recoveryAssignedToUserId, dutyFilter, radiusKm, searchQuery],
  );

  // Các KTV có toạ độ hợp lệ để vẽ marker lên bản đồ
  const mappableTechs = useMemo(() => {
    return visibleTechs.filter(
      (tech) => tech.latitude != null && tech.longitude != null,
    );
  }, [visibleTechs]);

  const nearestTech = visibleTechs.find((tech) => tech.distanceKm != null);
  const stalled = isDroneStalled(incident);
  // Số KTV đang trực trong vòng quét (không tính ô tìm kiếm) — con số hiện trên bản đồ.
  const inRadiusCount = useMemo(
    () =>
      radiusKm > 0
        ? candidateTechs.filter((c) => c.onDuty && c.distanceKm != null && c.distanceKm <= radiusKm).length
        : candidateTechs.filter((c) => c.onDuty && c.distanceKm != null).length,
    [candidateTechs, radiusKm],
  );

  // Hành trình GPS đã lưu + toạ độ live của KTV phụ trách
  const assignedPresence =
    incident.recoveryAssignedToUserId != null
      ? presenceByUserId.get(incident.recoveryAssignedToUserId)
      : undefined;
  const trackPath: RecoveryTrackWaypoint[] = useMemo(
    () =>
      buildRecoveryTrackPath({
        trackPoints: incident.recoveryTrackPoints,
        liveCoord:
          assignedPresence?.latitude != null && assignedPresence?.longitude != null
            ? {
                latitude: Number(assignedPresence.latitude),
                longitude: Number(assignedPresence.longitude),
                recordedAt: assignedPresence.lastLocatedAt ?? undefined,
                accuracyM: assignedPresence.accuracyM ?? null,
              }
            : null,
        mode: mapMode,
        recoveryStatus: incident.recoveryStatus,
      }),
    [incident.recoveryTrackPoints, assignedPresence, mapMode, incident.recoveryStatus],
  );

  const hasRecoveredCoords =
    incident.recoveredLatitude != null && incident.recoveredLongitude != null;
  const hasStationCoords =
    incident.recoveryStationLatitude != null && incident.recoveryStationLongitude != null;

  const extraMapPoints = useMemo(() => {
    const pts: [number, number][] = [];
    for (const wp of trackPath) {
      pts.push([wp.latitude, wp.longitude]);
    }
    if (hasRecoveredCoords) {
      pts.push([incident.recoveredLatitude!, incident.recoveredLongitude!]);
    }
    if (hasStationCoords) {
      pts.push([incident.recoveryStationLatitude!, incident.recoveryStationLongitude!]);
    }
    return pts;
  }, [
    trackPath,
    hasRecoveredCoords,
    incident.recoveredLatitude,
    incident.recoveredLongitude,
    hasStationCoords,
    incident.recoveryStationLatitude,
    incident.recoveryStationLongitude,
  ]);

  const selectedTech =
    candidateTechs.find((tech) => tech.id === selectedTechId) ??
    candidateTechs.find((tech) => tech.id === incident.recoveryAssignedToUserId) ??
    nearestTech;

  const handleAssign = async (technicianId: number, technicianName: string) => {
    if (!canAssign) return;
    try {
      await assign({
        id: incident.id,
        technicianId,
      }).unwrap();
      toast.success(
        t("admin.droneIncidents.recoveryDispatch.assignedTechToast", {
          name: technicianName,
        }),
      );
      setSelectedTechId(technicianId);
      onAssigned?.();
    } catch {
      if (incident.id === 999 || incident.id === 998) {
        toast.success(
          t("admin.droneIncidents.recoveryDispatch.assignedTechToastDemo", {
            name: technicianName,
          }),
        );
        setSelectedTechId(technicianId);
        onAssigned?.();
        return;
      }
      toast.error(t("admin.droneIncidents.recoveryDispatch.assignFailed"));
    }
  };

  const isLoading = usersLoading || presencesLoading;

  return (
    <div className="space-y-4">
      {/* 1. Header & Quick Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 p-3 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <div className={`p-2 rounded-lg ${isReviewMode ? "bg-indigo-100 text-indigo-700" : "bg-sky-100 text-sky-700"}`}>
            {isReviewMode ? (
              <History className="h-4 w-4" />
            ) : (
              <Radio className="h-4 w-4 animate-pulse" />
            )}
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-2">
              {canAssign
                ? t("admin.droneIncidents.recoveryDispatch.inlineTitle")
                : isTrackingLive
                  ? t("admin.droneIncidents.recoveryDispatch.trackingTitle")
                  : t("admin.droneIncidents.recoveryDispatch.historyTitle")}
              <Badge
                variant={canAssign ? "outline" : "secondary"}
                className={`text-[10px] ${
                  canAssign
                    ? "bg-amber-50 text-amber-800 border-amber-300 font-semibold"
                    : isTrackingLive
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold"
                      : "bg-indigo-50 text-indigo-800 border-indigo-300 font-semibold"
                }`}
              >
                {canAssign
                  ? t("admin.droneIncidents.recoveryDispatch.awaitingTech")
                  : isTrackingLive
                    ? t("admin.droneIncidents.recoveryDispatch.acceptedLocked")
                    : t("admin.droneIncidents.recoveryDispatch.historyBadge")}
              </Badge>
              {trackPath.length > 0 && (
                <Badge variant="outline" className="text-[10px] bg-white text-slate-700 border-slate-300 font-medium">
                  <RouteIcon className="h-3 w-3 mr-1 text-sky-600" />
                  {t("admin.droneIncidents.recoveryDispatch.trackPointsCount", { count: trackPath.length })}
                </Badge>
              )}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {canAssign
                ? t("admin.droneIncidents.recoveryDispatch.inlineHint")
                : isTrackingLive
                  ? t("admin.droneIncidents.recoveryDispatch.trackingHint")
                  : t("admin.droneIncidents.recoveryDispatch.historyHint", { points: trackPath.length })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canAssign && nearestTech && (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs shadow-xs"
              disabled={assignState.isLoading}
              onClick={() => handleAssign(nearestTech.id, nearestTech.fullName)}
            >
              <Zap className="mr-1.5 h-3.5 w-3.5" />
              {t("admin.droneIncidents.recoveryDispatch.assignNearest", {
                name: nearestTech.fullName,
                distance: kmLabel(nearestTech.distanceKm!),
              })}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setFitTrigger((prev) => prev + 1)}
            className="text-xs h-8"
            title={t("admin.droneIncidents.recoveryDispatch.fitTitle")}
          >
            <Maximize2 className="h-3.5 w-3.5 mr-1" />
            {t("admin.droneIncidents.recoveryDispatch.fitButton")}
          </Button>
        </div>
      </div>

      {/* Thông báo nếu đang tracking thực địa hoặc xem lại quá trình đã lưu */}
      {!canAssign && isTrackingLive && (
        <div className="p-3 rounded-lg bg-emerald-50/90 border border-emerald-200 text-emerald-950 text-xs flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-emerald-950">
              {t("admin.droneIncidents.recoveryDispatch.acceptedTitle", {
                name:
                  incident.recoveryTechnicianName ||
                  `#${incident.recoveryAssignedToUserId}`,
              })}
            </p>
            <p className="text-emerald-800 text-[11px] mt-0.5 leading-relaxed">
              {t("admin.droneIncidents.recoveryDispatch.acceptedHint")}
            </p>
          </div>
        </div>
      )}

      {/* Hệ thống đã báo việc cho cả vùng — chờ KTV đầu tiên bấm "Nhận việc" */}
      {incident.recoveryStatus === "OFFERED" && (
        <div className="p-3 rounded-lg bg-amber-50/90 border border-amber-200 text-amber-950 text-xs flex items-start gap-2.5">
          <Radio className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
          <div>
            <p className="font-bold">
              {t("admin.droneIncidents.recoveryDispatch.offeredTitle", {
                count: (incident.recoveryOffers ?? []).filter((o) => o.status === "OFFERED").length,
                radius: `${incidentRadiusKm} km`,
              })}
            </p>
            <p className="text-amber-800 text-[11px] mt-0.5 leading-relaxed">
              {t("admin.droneIncidents.recoveryDispatch.offeredHint")}
            </p>
          </div>
        </div>
      )}

      {/* 2. Thanh lọc bán kính R, Ca trực & Tìm kiếm */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2.5 rounded-lg border border-slate-200 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-700 flex items-center gap-1">
              <Crosshair className="h-3.5 w-3.5 text-red-500" />{" "}
              {t("admin.droneIncidents.recoveryDispatch.radius")}
            </span>
            <div className="flex items-center gap-1">
              {radiusChoices.map((r) => (
                <Button
                  key={r}
                  size="sm"
                  variant={radiusKm === r ? "default" : "outline"}
                  className={`h-7 text-xs px-2.5 ${
                    radiusKm === r ? "font-bold shadow-2xs" : ""
                  }`}
                  onClick={() => setRadiusKm(r)}
                >
                  {r === 0 ? t("common.all") : `${r} km`}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
            <span className="text-xs text-emerald-800 font-medium flex items-center gap-1.5 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              {t("admin.droneIncidents.recoveryDispatch.onShiftCount")}{" "}
              <b>{candidateTechs.length}</b>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-52 sm:w-60">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder={t(
                "admin.droneIncidents.recoveryDispatch.searchTechPhoneLocation",
              )}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 text-xs pl-8 bg-slate-50"
            />
          </div>
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            <Trans
              t={t}
              i18nKey="admin.droneIncidents.recoveryDispatch.mapCount"
              values={{ count: mappableTechs.length }}
              components={{ b: <b className="text-slate-900" /> }}
            />
          </span>
        </div>
      </div>

      {/* 3. Khu vực Bản đồ Leaflet (Trái) & Danh sách KTV lựa chọn (Phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Bản đồ Leaflet tương tác */}
        <div
          className={
            expanded
              ? "fixed inset-0 z-[60] isolate overflow-hidden bg-background"
              : "lg:col-span-7 h-[460px] rounded-xl overflow-hidden border border-slate-200 relative isolate z-0 shadow-inner bg-slate-100"
          }
        >
          <MapContainer
            center={[dropLat, dropLng]}
            zoom={14}
            style={{ width: "100%", height: "100%" }}
          >
            <BaseTileLayer />
            <MapExpandButton expanded={expanded} onToggle={() => setExpanded((v) => !v)} />

            {/* Điều khiển căn góc nhìn tự động bao gồm Điểm rơi, KTV, hành trình và trạm */}
            <MapAutoBounds
              incidentKey={`${incident.id}:${incident.recoveryStatus}`}
              dropLat={dropLat}
              dropLng={dropLng}
              techs={mappableTechs}
              extraPoints={extraMapPoints}
              triggerFit={fitTrigger}
            />

            {/* Vòng tròn bán kính R + vòng quét radar (tắt vòng quét xoay khi đã kết thúc thu hồi) */}
            {radiusKm > 0 && (
              <Circle
                center={[dropLat, dropLng]}
                radius={radiusKm * 1000}
                pathOptions={{
                  color: "#10b981",
                  fillColor: "#10b981",
                  fillOpacity: 0.04,
                  weight: 2,
                  dashArray: "6, 6",
                }}
              />
            )}
            {radiusKm > 0 && !isReviewMode && (
              <RadarSweep lat={dropLat} lng={dropLng} radiusM={radiusKm * 1000} />
            )}

            {/* Đường hành trình di chuyển của KTV (GPS thực tế đã lưu + realtime) */}
            {trackPath.length > 1 && (
              <Polyline
                positions={trackPath.map((wp) => [wp.latitude, wp.longitude])}
                pathOptions={{
                  color: "#0284c7",
                  weight: 3.5,
                  opacity: 0.85,
                  dashArray: isReviewMode ? undefined : "8, 6",
                }}
              />
            )}

            {/* Các mốc toạ độ đã lưu trên đường đi */}
            {trackPath.map((wp, idx) => (
              <CircleMarker
                key={`track-${idx}-${wp.recordedAt}`}
                center={[wp.latitude, wp.longitude]}
                radius={wp.source === "LIVE" ? 5 : 4}
                pathOptions={{
                  color: "#ffffff",
                  weight: 1.5,
                  fillColor:
                    wp.source === "CLAIM" || wp.source === "ACCEPT"
                      ? "#059669"
                      : wp.source === "SUBMIT"
                        ? "#16a34a"
                        : "#0284c7",
                  fillOpacity: 0.95,
                }}
              >
                <Tooltip direction="top" offset={[0, -6]}>
                  <div className="text-[11px] font-sans space-y-0.5">
                    <p className="font-bold text-slate-900">
                      {t("admin.droneIncidents.recoveryDispatch.trackWaypoint", {
                        source: wp.source,
                      })}
                    </p>
                    <p className="font-mono text-[10px] text-slate-600">
                      {wp.latitude.toFixed(5)}, {wp.longitude.toFixed(5)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatDateTime(wp.recordedAt)}
                    </p>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}

            {/* Đường nối từ điểm rơi tới vị trí xác nhận tìm thấy & từ vị trí tìm thấy tới trạm bàn giao */}
            {hasRecoveredCoords && (
              <Polyline
                positions={[
                  [dropLat, dropLng],
                  [incident.recoveredLatitude!, incident.recoveredLongitude!],
                ]}
                pathOptions={{
                  color: "#10b981",
                  weight: 2.5,
                  dashArray: "5, 5",
                  opacity: 0.85,
                }}
              />
            )}
            {hasStationCoords && (
              <Polyline
                positions={[
                  hasRecoveredCoords
                    ? [incident.recoveredLatitude!, incident.recoveredLongitude!]
                    : [dropLat, dropLng],
                  [incident.recoveryStationLatitude!, incident.recoveryStationLongitude!],
                ]}
                pathOptions={{
                  color: "#4f46e5",
                  weight: 2.5,
                  dashArray: "6, 6",
                  opacity: 0.8,
                }}
              />
            )}

            {/* Marker Điểm rơi / Drone dừng */}
            <Marker position={[dropLat, dropLng]} icon={DROP_PIN_ICON}>
              <Popup>
                <div className="text-xs space-y-1">
                  <p className="font-bold text-red-600 flex items-center gap-1">
                    {stalled
                      ? t("admin.droneIncidents.recoveryDispatch.stallPin")
                      : t("admin.droneIncidents.recoveryDispatch.dropPinInline")}
                  </p>
                  <p>
                    {t("admin.droneIncidents.recoveryDispatch.incidentCode")}{" "}
                    <b>{incident.incidentCode}</b>
                  </p>
                  <p>
                    {t("admin.droneIncidents.recoveryDispatch.coords", {
                      lat: dropLat.toFixed(6),
                      lon: dropLng.toFixed(6),
                    })}
                  </p>
                </div>
              </Popup>
            </Marker>

            {/* Marker vị trí KTV xác nhận tìm thấy kiện */}
            {hasRecoveredCoords && (
              <Marker
                position={[incident.recoveredLatitude!, incident.recoveredLongitude!]}
                icon={RECOVERED_PIN_ICON}
              >
                <Tooltip direction="top" offset={[0, -18]}>
                  <div className="text-xs font-sans">
                    <p className="font-bold text-emerald-700">
                      {t("admin.droneIncidents.recoveryDispatch.recoveredPin")}
                    </p>
                    <p className="text-[10px] font-mono text-slate-600">
                      {incident.recoveredLatitude!.toFixed(5)},{" "}
                      {incident.recoveredLongitude!.toFixed(5)}
                    </p>
                  </div>
                </Tooltip>
                <Popup>
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-emerald-700">
                      {t("admin.droneIncidents.recoveryDispatch.recoveredPin")}
                    </p>
                    <p className="font-mono text-[11px]">
                      {t("admin.droneIncidents.recoveryDispatch.coords", {
                        lat: incident.recoveredLatitude!.toFixed(6),
                        lon: incident.recoveredLongitude!.toFixed(6),
                      })}
                    </p>
                    <p className="text-[11px] text-slate-700">
                      {t("admin.droneIncidents.recoveryDispatch.recoveredFromDrop", {
                        meters: Math.round(
                          distanceKm(
                            dropLat,
                            dropLng,
                            incident.recoveredLatitude!,
                            incident.recoveredLongitude!,
                          ) * 1000,
                        ),
                      })}
                    </p>
                  </div>
                </Popup>
              </Marker>
            )}

            {/* Marker Trạm bay / Hub tiếp nhận kiện */}
            {hasStationCoords && (
              <Marker
                position={[incident.recoveryStationLatitude!, incident.recoveryStationLongitude!]}
                icon={STATION_PIN_ICON}
              >
                <Tooltip direction="top" offset={[0, -18]}>
                  <div className="text-xs font-sans">
                    <p className="font-bold text-indigo-700">
                      {incident.recoveryStationName ||
                        t("admin.droneIncidents.recoveryDispatch.stationPoint")}
                    </p>
                  </div>
                </Tooltip>
                <Popup>
                  <div className="text-xs space-y-1 max-w-[220px]">
                    <p className="font-bold text-indigo-700">
                      {t("admin.droneIncidents.recoveryDispatch.stationPin")}
                    </p>
                    {incident.recoveryStationName && (
                      <p className="font-semibold text-slate-900">{incident.recoveryStationName}</p>
                    )}
                    {incident.recoveryStationAddress && (
                      <p className="text-[11px] text-muted-foreground">
                        {incident.recoveryStationAddress}
                      </p>
                    )}
                  </div>
                </Popup>
              </Marker>
            )}

            {/* KTV: ảnh đại diện + tên bên dưới, viền theo chuyên môn / lời báo việc */}
            {mappableTechs.map((tech) => {
              const isKiosk = tech.role === "LOCKER_TECHNICIAN";
              const isSelected = selectedTech?.id === tech.id;
              const icon = createTechAvatarIcon({
                role: tech.role,
                fullName: tech.fullName,
                imageUrl: tech.imageUrl,
                distanceKm: tech.distanceKm,
                selected: isSelected,
                onDuty: tech.onDuty,
                offerStatus: tech.offerStatus,
                offerLabel: recoveryOfferStatusLabel(t, tech.offerStatus),
              });

              return (
                <Marker
                  key={tech.id}
                  position={[tech.latitude!, tech.longitude!]}
                  icon={icon}
                  eventHandlers={{
                    click: () => setSelectedTechId(tech.id),
                  }}
                >
                  {/* Tooltip khi rê chuột - Không dùng permanent để tránh rối mắt */}
                  <Tooltip direction="top" offset={[0, -22]}>
                    <div className="text-xs p-1 space-y-0.5 font-sans min-w-[130px]">
                      <p className="font-bold text-slate-900">{tech.fullName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {tech.roleLabel} ·{" "}
                        <span
                          className={
                            tech.onDuty
                              ? "text-emerald-600 font-semibold"
                              : "text-slate-500"
                          }
                        >
                          {tech.onDuty
                            ? t("admin.droneIncidents.recoveryDispatch.onDutyTag")
                            : t("admin.droneIncidents.recoveryDispatch.offShiftTag")}
                        </span>
                      </p>
                      {tech.distanceKm != null && (
                        <p className="text-[11px] text-emerald-700 font-semibold">
                          {t("admin.droneIncidents.recoveryDispatch.distance", {
                            distance: kmLabel(tech.distanceKm),
                          })}
                        </p>
                      )}
                    </div>
                  </Tooltip>

                  <Popup>
                    <div className="text-xs space-y-1.5 p-1 min-w-[190px]">
                      <div className="flex items-center justify-between gap-2 border-b pb-1">
                        <span className="font-bold text-sm text-foreground">
                          {tech.fullName}
                        </span>
                        <Badge
                          variant="secondary"
                          className={
                            isKiosk
                              ? "bg-sky-100 text-sky-800 text-[10px]"
                              : "bg-orange-100 text-orange-800 text-[10px]"
                          }
                        >
                          {tech.roleLabel}
                        </Badge>
                      </div>

                      <div className="space-y-1 text-slate-700">
                        {tech.distanceKm != null && (
                          <p className="text-emerald-700 font-semibold flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {t(stalled ? "admin.droneIncidents.recoveryDispatch.fromStall" : "admin.droneIncidents.recoveryDispatch.fromDrop", {
                              distance: kmLabel(tech.distanceKm),
                            })}
                          </p>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          {t("admin.droneIncidents.recoveryDispatch.shift")}{" "}
                          <b
                            className={
                              tech.onDuty ? "text-emerald-700" : "text-slate-500"
                            }
                          >
                            {tech.onDuty
                              ? t("admin.droneIncidents.recoveryDispatch.onShiftLong")
                              : t("admin.droneIncidents.recoveryDispatch.offShift")}
                          </b>
                        </p>
                        {tech.deviceInfo && (
                          <p
                            className="text-[11px] text-muted-foreground truncate"
                            title={tech.deviceInfo}
                          >
                            📍 {tech.deviceInfo}
                          </p>
                        )}
                        {tech.phoneNumber && (
                          <p className="text-[11px] text-muted-foreground font-mono">
                            📞 {tech.phoneNumber}
                          </p>
                        )}
                      </div>

                      {canAssign ? (
                        <Button
                          size="sm"
                          className="w-full mt-2 h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                          disabled={assignState.isLoading}
                          onClick={() => handleAssign(tech.id, tech.fullName)}
                        >
                          <UserCheck className="mr-1 h-3.5 w-3.5" />
                          {t("admin.droneIncidents.recoveryDispatch.assignThis")}
                        </Button>
                      ) : tech.id === incident.recoveryAssignedToUserId ? (
                        <div className="mt-2 text-center py-1 px-2 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                          {t("admin.droneIncidents.recoveryDispatch.inCharge")}
                        </div>
                      ) : (
                        <div className="mt-2 text-center text-muted-foreground italic text-[11px]">
                          {t("admin.droneIncidents.recoveryDispatch.assignmentLocked")}
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* Kết quả quét: số KTV đang trực trong bán kính */}
          <div
            className="absolute top-2 left-12 z-[1000] bg-slate-900/85 text-white backdrop-blur-xs px-3 py-1.5 rounded-lg text-xs shadow-sm flex items-center gap-2 select-none"
            data-testid="radar-count"
          >
            <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
            {radiusKm > 0
              ? t("admin.droneIncidents.recoveryDispatch.radarCount", {
                  count: inRadiusCount,
                  radius: `${radiusKm} km`,
                })
              : t("admin.droneIncidents.recoveryDispatch.radarCountAll", {
                  count: inRadiusCount,
                })}
          </div>

          {/* Chú giải góc bản đồ theo màu sắc trực quan */}
          <div className="absolute bottom-2 left-2 z-[1000] bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-slate-200 text-xs shadow-sm flex flex-wrap items-center gap-3 select-none max-w-[calc(100%-1rem)]">
            <span className="flex items-center gap-1.5 text-slate-700 font-medium">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 shadow-2xs"></span>
              {stalled
                ? t("admin.droneIncidents.recoveryDispatch.stallPoint")
                : t("admin.droneIncidents.recoveryDispatch.dropPoint")}
            </span>
            <span className="flex items-center gap-1.5 text-slate-700 font-medium">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-sky-500 shadow-2xs"></span>
              {t("admin.maintenance.specialty.kioskShort")}
            </span>
            <span className="flex items-center gap-1.5 text-slate-700 font-medium">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-orange-500 shadow-2xs"></span>
              {t("admin.maintenance.specialty.droneShort")}
            </span>
            {trackPath.length > 1 && (
              <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                <span className="inline-block w-3.5 h-0.5 bg-sky-600 rounded-full"></span>
                {t("admin.droneIncidents.recoveryDispatch.trackPathLabel")}
              </span>
            )}
            {hasRecoveredCoords && (
              <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600 shadow-2xs"></span>
                {t("admin.droneIncidents.recoveryDispatch.recoveredPoint")}
              </span>
            )}
            {hasStationCoords && (
              <span className="flex items-center gap-1.5 text-indigo-700 font-medium">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-indigo-600 shadow-2xs"></span>
                {t("admin.droneIncidents.recoveryDispatch.stationPoint")}
              </span>
            )}
          </div>
        </div>

        {/* Danh sách KTV lựa chọn & Cột phân công */}
        <div className="lg:col-span-5 h-[460px] flex flex-col border border-slate-200 rounded-xl bg-white overflow-hidden shadow-2xs">
          <div className="p-3 border-b bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Navigation className="h-3.5 w-3.5 text-primary" />
              {t("admin.droneIncidents.recoveryDispatch.listTitleCount", {
                count: visibleTechs.length,
              })}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {t("admin.droneIncidents.recoveryDispatch.clickToSelect")}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {isLoading ? (
              <div className="py-16 text-center text-xs text-muted-foreground">
                <AppLoading size={72} message={t("admin.droneIncidents.recoveryDispatch.loadingGps")} />
              </div>
            ) : visibleTechs.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <AlertTriangle className="h-7 w-7 text-amber-500 mx-auto opacity-70" />
                <p className="text-xs font-medium text-muted-foreground">
                  {radiusKm > 0
                    ? t("admin.droneIncidents.recoveryDispatch.noneInRadiusShort", {
                        radius: `${radiusKm} km`,
                      })
                    : t(
                        "admin.droneIncidents.recoveryDispatch.noneInThisRadiusShort",
                      )}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs h-7"
                  onClick={() => setRadiusKm(0)}
                >
                  {t("admin.droneIncidents.recoveryDispatch.viewAll")}
                </Button>
              </div>
            ) : (
              visibleTechs.map((tech, idx) => {
                const isKiosk = tech.role === "LOCKER_TECHNICIAN";
                const isSelected = selectedTech?.id === tech.id;
                const isAssigned =
                  tech.id === incident.recoveryAssignedToUserId;
                const isNearest = idx === 0 && tech.distanceKm != null;

                return (
                  <div
                    key={tech.id}
                    onClick={() => setSelectedTechId(tech.id)}
                    className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all ${
                      isSelected
                        ? "bg-emerald-50/90 border-emerald-500 shadow-2xs ring-1 ring-emerald-500"
                        : isAssigned
                        ? "bg-sky-50/70 border-sky-300"
                        : "bg-white hover:bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            tech.onDuty ? "bg-emerald-500" : "bg-slate-300"
                          }`}
                          title={
                            tech.onDuty
                              ? t("admin.droneIncidents.recoveryDispatch.onShift")
                              : t("admin.droneIncidents.recoveryDispatch.offShift")
                          }
                        />
                        <span className="font-bold text-slate-900 truncate">
                          {tech.fullName}
                        </span>
                        <Badge
                          variant="secondary"
                          className={
                            isKiosk
                              ? "bg-sky-100 text-sky-800 text-[9px] px-1.5 py-0"
                              : "bg-orange-100 text-orange-800 text-[9px] px-1.5 py-0"
                          }
                        >
                          {isKiosk ? (
                            <Building2 className="inline mr-0.5 h-2.5 w-2.5" />
                          ) : (
                            <DroneIcon className="inline mr-0.5 h-2.5 w-2.5" />
                          )}
                          {tech.roleLabel}
                        </Badge>
                        {isNearest && (
                          <Badge className="bg-emerald-600 text-white text-[9px] px-1 py-0">
                            {t("admin.droneIncidents.recoveryDispatch.nearest")}
                          </Badge>
                        )}
                        {(tech.offerStatus === "OFFERED" || tech.offerStatus === "CLAIMED") && (
                          <Badge
                            className={`text-white text-[9px] px-1 py-0 ${
                              tech.offerStatus === "CLAIMED" ? "bg-emerald-600" : "bg-amber-600"
                            }`}
                          >
                            {recoveryOfferStatusLabel(t, tech.offerStatus)}
                          </Badge>
                        )}
                      </div>

                      {isSelected && (
                        <span className="flex items-center gap-0.5 text-emerald-700 font-bold text-[11px] shrink-0">
                          <Check className="h-3.5 w-3.5" />
                          {t("admin.droneIncidents.recoveryDispatch.selected")}
                        </span>
                      )}
                      {isAssigned && !isSelected && (
                        <Badge className="bg-sky-600 text-white text-[9px] px-1 py-0 shrink-0">
                          {t("admin.drones.missionStatus.assigned")}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-muted-foreground">
                      {tech.distanceKm != null ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />
                          {kmLabel(tech.distanceKm)}
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          {t("admin.droneIncidents.recoveryDispatch.noCoords")}
                        </span>
                      )}
                      {tech.deviceInfo && (
                        <span className="truncate max-w-[200px]" title={tech.deviceInfo}>
                          · {tech.deviceInfo}
                        </span>
                      )}
                      {tech.phoneNumber && (
                        <span className="font-mono">· {tech.phoneNumber}</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 4. Khung hành động phân công KTV đã chọn */}
          <div className="p-3 border-t bg-slate-50/90 space-y-2">
            {selectedTech ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">
                    {t("admin.droneIncidents.recoveryDispatch.selectedTech")}
                  </p>
                  <p className="font-bold text-slate-900 text-xs truncate">
                    {selectedTech.fullName} · {selectedTech.roleLabel}{" "}
                    {selectedTech.distanceKm != null &&
                      `(${kmLabel(selectedTech.distanceKm)})`}
                  </p>
                </div>

                {canAssign ? (
                  <Button
                    size="sm"
                    className="bg-primary hover:bg-primary/90 text-white font-semibold text-xs px-3 shadow-xs shrink-0"
                    disabled={assignState.isLoading}
                    onClick={() =>
                      handleAssign(selectedTech.id, selectedTech.fullName)
                    }
                  >
                    {assignState.isLoading ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {t("admin.droneIncidents.recoveryDispatch.assignThis")}
                  </Button>
                ) : (
                  <Badge
                    variant="outline"
                    className="bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold text-[10px]"
                  >
                    {t("admin.droneIncidents.recoveryDispatch.lockedShort")}
                  </Badge>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic text-center">
                {t("admin.droneIncidents.recoveryDispatch.selectPrompt")}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

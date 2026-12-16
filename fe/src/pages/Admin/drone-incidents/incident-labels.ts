import type { TFunction } from "i18next";

/** Nhãn đã dịch cho các mã của sự cố rơi kiện; mã lạ thì hiện nguyên mã (không mất thông tin). */
const GPS_SOURCES: Record<string, string> = {
  TELEMETRY: "telemetry",
  LAST_TELEMETRY: "lastTelemetry",
  MANUAL_DEVICE: "manualDevice",
  FLIGHT_PATH: "flightPath",
  ESTIMATED_ROUTE: "estimatedRoute",
  FALLBACK_DEFAULT: "fallbackDefault",
};
const OUTCOMES: Record<string, string> = { FOUND: "found", NOT_FOUND: "notFound", UNSAFE: "unsafe" };
const CONDITIONS: Record<string, string> = {
  INTACT: "intact",
  MINOR_DAMAGE: "minorDamage",
  MAJOR_DAMAGE: "majorDamage",
  UNUSABLE: "unusable",
  UNKNOWN: "unknown",
};
const KINDS: Record<string, string> = { PARCEL_DROP: "parcelDrop", DRONE_STALLED: "droneStalled" };
const STALL_REASONS: Record<string, string> = { STATIONARY: "stationary", SIGNAL_LOST: "signalLost" };
const OFFER_STATUSES: Record<string, string> = { OFFERED: "offered", CLAIMED: "claimed", WITHDRAWN: "withdrawn" };

function label(t: TFunction, group: string, table: Record<string, string>, value: string | null | undefined) {
  if (!value) return null;
  const key = table[value];
  return key ? t(`admin.droneIncidents.codes.${group}.${key}`) : value;
}

export const gpsSourceLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "gpsSource", GPS_SOURCES, value);
export const recoveryOutcomeLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "outcome", OUTCOMES, value);
export const parcelConditionLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "condition", CONDITIONS, value);
/** Sự cố cũ không có loại ⇒ rơi kiện. */
export const incidentKindLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "kind", KINDS, value || "PARCEL_DROP");
export const stallReasonLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "stallReason", STALL_REASONS, value);
export const recoveryOfferStatusLabel = (t: TFunction, value: string | null | undefined) =>
  label(t, "offerStatus", OFFER_STATUSES, value);

export const isDroneStalled = (incident: { incidentKind?: string | null }) =>
  incident.incidentKind === "DRONE_STALLED";

/** Các trạng thái thu hồi admin còn giao / đổi KTV được (OFFERED: đã báo vùng nhưng chưa ai nhận). */
export const ASSIGNABLE_RECOVERY_STATUSES = ["OPEN", "AWAITING_ASSIGNMENT", "OFFERED", "ASSIGNED"];
export const canAssignRecovery = (recoveryStatus: string | null | undefined) =>
  ASSIGNABLE_RECOVERY_STATUSES.includes(recoveryStatus ?? "");

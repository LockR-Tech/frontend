import i18n from "~/utils/i18n";
import { parseBackendDateTime } from "~/lib/datetime";

export const END_REASONS = [
  "DISARMED",
  "DROP_REPORTED",
  "STALL_DETECTED",
  "AUTOPILOT_LOST",
  "INTERRUPTED",
] as const;

export type FlightLogSourceKind = "DEMO" | "LIVE_TELEMETRY" | "REAL";

export function sessionSource(sessionId: string | null | undefined): FlightLogSourceKind {
  if (sessionId && sessionId.startsWith("demo-")) return "DEMO";
  if (sessionId && sessionId.startsWith("live-")) return "LIVE_TELEMETRY";
  return "REAL";
}

export function isDemoSession(sessionId: string | null | undefined): boolean {
  return sessionSource(sessionId) === "DEMO";
}

export function sourceBadgeTone(kind: FlightLogSourceKind): string {
  if (kind === "DEMO") {
    return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
  }
  if (kind === "LIVE_TELEMETRY") {
    return "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300";
  }
  return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
}

/** Lý do phiên hộp đen kết thúc (Pi ghi). Mã lạ vẫn hiện nguyên văn. */
export function endReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "—";
  return i18n.t(`admin.flightLogs.endReason.${reason}`, { defaultValue: reason });
}

export function endReasonTone(reason: string | null | undefined): string {
  if (reason === "DISARMED") return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  if (reason === "AUTOPILOT_LOST" || reason === "DROP_REPORTED" || reason === "STALL_DETECTED") {
    return "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
}

export function severityTone(severity: string): string {
  if (severity === "CRITICAL") return "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300";
  if (severity === "WARNING") return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
}

export function severityDot(severity: string): string {
  if (severity === "CRITICAL") return "bg-red-600";
  if (severity === "WARNING") return "bg-amber-500";
  return "bg-slate-400";
}

export function severityLabel(severity: string): string {
  return i18n.t(`admin.flightLogs.severity.${severity}`, { defaultValue: severity });
}

/** Tên loại sự kiện; loại mới Pi thêm sau vẫn hiện mã. */
export function eventTypeLabel(type: string): string {
  return i18n.t(`admin.flightLogs.eventType.${type}`, { defaultValue: type });
}

export function missionLinkLabel(link: string): string {
  return i18n.t(`admin.flightLogs.link.${link}`, { defaultValue: link });
}

/** 754 ⇒ "12:34", 3725 ⇒ "1:02:05". */
export function clock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, "0")}` : `${mm}:${String(s).padStart(2, "0")}`;
}

/** Tổng giờ bay của thẻ: "3 giờ 12 phút" / "45 phút" / "40 giây". */
export function hoursLabel(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return i18n.t("admin.flightLogs.units.seconds", { value: total });
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0
    ? i18n.t("admin.flightLogs.units.hoursMinutes", { h, m })
    : i18n.t("admin.flightLogs.units.minutes", { value: m });
}

export function metersLabel(meters: number | null | undefined): string {
  if (meters == null) return "—";
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

export function num(value: number | null | undefined, digits = 1, unit = ""): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}${unit}`;
}

/** "97% → 72%"; thiếu số nào thì "—" ở chỗ đó, thiếu cả hai thì null (ô hiện —). */
export function batteryRange(start: number | null | undefined, end: number | null | undefined): string | null {
  if (start == null && end == null) return null;
  const pct = (v: number | null | undefined) => (v == null ? "—" : `${v}%`);
  return `${pct(start)} → ${pct(end)}`;
}

export function bytesLabel(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Mili-giây UTC của một LocalDateTime backend (không offset). */
export function epochMs(value: string | null | undefined): number | null {
  return parseBackendDateTime(value ?? null)?.getTime() ?? null;
}

/** "T+mm:ss" tính từ lúc arm (hoặc lúc bắt đầu ghi nếu không có arm); trước arm là "T−". */
export function sinceArm(at: string, origin: number | null): string {
  const ms = epochMs(at);
  if (ms == null || origin == null) return "";
  const diff = (ms - origin) / 1000;
  return diff < 0 ? `T−${clock(-diff)}` : `T+${clock(diff)}`;
}

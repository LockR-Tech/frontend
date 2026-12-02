export interface MaintenanceAlertReport {
  status?: string | null;
  overdue?: boolean | null;
  category?: string | null;
  droneUnitId?: number | null;
  title?: string | null;
  description?: string | null;
  cellType?: string | null;
  lockerName?: string | null;
  lockerCode?: string | null;
}

export interface AdminNavAlertsInput {
  droneOrders?: Array<{ status: string; deliveryStage?: string | null }>;
  reports?: MaintenanceAlertReport[];
  dropIncidents?: Array<{ status: string }>;
  pendingRefundTotal?: number;
  lockerAwaitingReview?: number;
  droneAwaitingReview?: number;
}

/** Chặng drone đã cất cánh và chưa hạ cánh — giống thẻ "Đang bay" ở trang Hành trình drone. */
const DRONE_FLIGHT_STAGES = new Set(["LAUNCHING", "DEPARTED", "EN_ROUTE", "APPROACHING", "ARRIVED"]);
const FINISHED_ORDER_STATUSES = new Set(["COMPLETED", "CANCELED", "EXPIRED"]);
/** Sự cố rơi kiện đã xong việc — mọi trạng thái khác còn cần admin theo dõi. */
const DONE_DROP_INCIDENT_STATUSES = new Set(["RESOLVED", "CLOSED"]);

const DRONE_KEYWORDS = [
  "drone",
  "đội bay",
  "pin drone",
  "gãy càng",
  "mất thăng bằng",
  "hạ cánh",
  "bãi đáp",
  "cánh quay",
  "hiệu chuẩn bay",
];

/** Phát hiện phiếu sự cố liên quan đến Drone để phân tách Kiosk / Drone thống nhất mọi nơi. */
export function isDroneReport(r: MaintenanceAlertReport): boolean {
  if (r.category) return r.category === "DRONE";
  if (r.droneUnitId != null) return true;
  const title = (r.title ?? "").toLowerCase();
  const desc = (r.description ?? "").toLowerCase();
  const cellType = (r.cellType ?? "").toUpperCase();
  const lockerName = (r.lockerName ?? "").toLowerCase();
  const lockerCode = (r.lockerCode ?? "").toLowerCase();
  if (cellType === "DRONE") return true;
  if (lockerName.includes("drone") || lockerCode.includes("drone")) return true;
  return DRONE_KEYWORDS.some((kw) => title.includes(kw) || desc.includes(kw));
}

/**
 * Mục sidebar cần hiện chấm đỏ (đường dẫn → true):
 * - Hành trình drone: có đơn drone đang bay.
 * - Bảo trì & sự cố Kiosk / Drone: có phiếu sự cố MỚI (OPEN) hoặc quá hạn SLA, hoặc lịch bảo trì chờ ghi nhận.
 * - Sự cố rơi kiện: có sự cố chưa "Đã giải quyết" / "Đã đóng".
 * - Hoàn tiền: có yêu cầu chờ hoàn.
 */
export function computeAdminNavAlerts({
  droneOrders = [],
  reports = [],
  dropIncidents = [],
  pendingRefundTotal = 0,
  lockerAwaitingReview = 0,
  droneAwaitingReview = 0,
}: AdminNavAlertsInput): Record<string, boolean> {
  const flying = droneOrders.some(
    (o) => !FINISHED_ORDER_STATUSES.has(o.status) && DRONE_FLIGHT_STAGES.has(o.deliveryStage ?? ""),
  );
  const needsReportAttention = (r: MaintenanceAlertReport) => r.status === "OPEN" || Boolean(r.overdue);
  const kioskReportAlert = reports.some((r) => !isDroneReport(r) && needsReportAttention(r));
  const droneReportAlert = reports.some((r) => isDroneReport(r) && needsReportAttention(r));
  const openDropIncident = dropIncidents.some((i) => !DONE_DROP_INCIDENT_STATUSES.has(i.status));

  return {
    "/admin/drone-orders": flying,
    "/admin/kiosk-maintenance": kioskReportAlert || lockerAwaitingReview > 0,
    "/admin/drone-maintenance": droneReportAlert || droneAwaitingReview > 0,
    "/admin/drone-incidents": openDropIncident,
    "/admin/refunds": pendingRefundTotal > 0,
  };
}

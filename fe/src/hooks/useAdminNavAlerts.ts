import { useMemo } from "react";
import { useAuth } from "~/context/auth-context";
import { useGetAdminDroneOrderListQuery } from "~/pages/Admin/drone-orders/droneOrderListApi";
import { isDroneReport } from "~/pages/Admin/maintenance/maintenancePhotos";
import { useGetDroneIncidentsQuery } from "~/stores/apis/admin/droneIncidents";
import {
  useGetAllAdminReportsQuery,
  useGetPagedMaintenanceSchedulesQuery,
} from "~/stores/apis/admin/lockerOps";
import { useGetAdminRefundsQuery } from "~/stores/apis/admin/payments";

/**
 * Dự phòng khi mất WebSocket: bình thường `useAdminRealtimeSync` đã báo các query này tải lại ngay
 * khi dữ liệu đổi. Tham số query trùng với trang tương ứng nên hai nơi dùng chung một bản cache.
 */
const POLL_MS = 30_000;

/** Chặng drone đã cất cánh và chưa hạ cánh — giống thẻ "Đang bay" ở trang Hành trình drone. */
const DRONE_FLIGHT_STAGES = new Set(["LAUNCHING", "DEPARTED", "EN_ROUTE", "APPROACHING", "ARRIVED"]);
const FINISHED_ORDER_STATUSES = new Set(["COMPLETED", "CANCELED", "EXPIRED"]);
/** Sự cố rơi kiện đã xong việc — mọi trạng thái khác còn cần admin theo dõi. */
const DONE_DROP_INCIDENT_STATUSES = new Set(["RESOLVED", "CLOSED"]);

type ScheduleTarget = "LOCKER" | "DRONE";

/**
 * Số lịch bảo trì có lần kiểm tra KTV đã nộp, chờ admin ghi nhận kết quả.
 * `awaitingReviewCount` của server không phụ thuộc bộ lọc trạng thái nên chỉ cần xin 1 dòng.
 */
export function useScheduleAwaitingReviewCount(target: ScheduleTarget, skip = false): number {
  const { data } = useGetPagedMaintenanceSchedulesQuery(
    { target, status: "ALL", page: 0, size: 1 },
    { skip, pollingInterval: POLL_MS },
  );
  return data?.data?.awaitingReviewCount ?? 0;
}

/**
 * Mục sidebar cần hiện chấm đỏ (đường dẫn → true): có việc mới admin phải vào kiểm tra ngay.
 * - Hành trình drone: có đơn drone đang bay.
 * - Bảo trì & sự cố Kiosk / Drone: có phiếu sự cố quá hạn SLA, hoặc lịch bảo trì có phiếu kiểm tra cần ghi nhận.
 * - Sự cố rơi kiện: có sự cố chưa "Đã giải quyết" / "Đã đóng".
 * - Hoàn tiền: có yêu cầu chờ hoàn.
 */
export function useAdminNavAlerts(): Record<string, boolean> {
  const { hasPermission } = useAuth();
  const noAdmin = !hasPermission("admin_access");
  const noPayments = !hasPermission("view_payments");

  const { data: droneOrders } = useGetAdminDroneOrderListQuery(
    { includeFinished: false },
    { skip: noAdmin, pollingInterval: POLL_MS },
  );
  const { data: reports } = useGetAllAdminReportsQuery(undefined, {
    skip: noAdmin,
    pollingInterval: POLL_MS,
  });
  const lockerAwaitingReview = useScheduleAwaitingReviewCount("LOCKER", noAdmin);
  const droneAwaitingReview = useScheduleAwaitingReviewCount("DRONE", noAdmin);
  const { data: dropIncidents } = useGetDroneIncidentsQuery(undefined, {
    skip: noAdmin,
    pollingInterval: POLL_MS,
  });
  const { data: pendingRefunds } = useGetAdminRefundsQuery(
    { status: ["PENDING"], size: 1 },
    { skip: noPayments, pollingInterval: POLL_MS },
  );

  return useMemo(() => {
    const flying = (droneOrders?.data ?? []).some(
      (o) => !FINISHED_ORDER_STATUSES.has(o.status) && DRONE_FLIGHT_STAGES.has(o.deliveryStage ?? ""),
    );
    const overdue = (reports?.data ?? []).filter((r) => r.overdue);
    const kioskOverdue = overdue.some((r) => !isDroneReport(r));
    const droneOverdue = overdue.some((r) => isDroneReport(r));
    const openDropIncident = (dropIncidents?.data ?? []).some(
      (i) => !DONE_DROP_INCIDENT_STATUSES.has(i.status),
    );
    const refundsPending = (pendingRefunds?.data?.totalElements ?? 0) > 0;

    return {
      "/admin/drone-orders": flying,
      "/admin/kiosk-maintenance": kioskOverdue || lockerAwaitingReview > 0,
      "/admin/drone-maintenance": droneOverdue || droneAwaitingReview > 0,
      "/admin/drone-incidents": openDropIncident,
      "/admin/refunds": refundsPending,
    };
  }, [droneOrders, reports, dropIncidents, pendingRefunds, lockerAwaitingReview, droneAwaitingReview]);
}

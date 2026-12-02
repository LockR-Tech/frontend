import { useMemo } from "react";
import { useAuth } from "~/context/auth-context";
import { computeAdminNavAlerts } from "~/lib/admin-nav-alerts";
import { useGetAdminDroneOrderListQuery } from "~/pages/Admin/drone-orders/droneOrderListApi";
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
 * Mục sidebar cần hiện chấm đỏ (đường dẫn → true): có việc mới hoặc quá hạn admin phải vào kiểm tra.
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

  return useMemo(
    () =>
      computeAdminNavAlerts({
        droneOrders: droneOrders?.data ?? [],
        reports: reports?.data ?? [],
        dropIncidents: dropIncidents?.data ?? [],
        pendingRefundTotal: pendingRefunds?.data?.totalElements ?? 0,
        lockerAwaitingReview,
        droneAwaitingReview,
      }),
    [droneOrders, reports, dropIncidents, pendingRefunds, lockerAwaitingReview, droneAwaitingReview],
  );
}

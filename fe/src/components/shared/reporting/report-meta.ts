// Nhãn, màu và biểu tượng cho các enum nghiệp vụ dùng ở 3 màn hình báo cáo admin.
//
// Giá trị enum lấy từ docs/01-overview/admin-reporting-api.md § 0.6 — đây là bộ
// backend THỰC SỰ sinh ra, khác bộ legacy giặt ủi ở `src/types/admin/enums.ts`
// (bộ cũ vẫn dùng cho các màn hình khác nên không xoá).
//
// Mọi hàm `…Meta` đều trả về giá trị dự phòng khi gặp mã lạ, để màn hình không vỡ
// nếu backend thêm trạng thái mới.

import {
  AlertTriangle,
  Banknote,
  Box,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Hourglass,
  Landmark,
  Package,
  PackageCheck,
  Drone as DroneIcon,
  Route,
  Smartphone,
  Timer,
  Undo2,
  XCircle,
} from "lucide-react";
import type {
  AdminOrderPaymentStatus,
  AdminOrderStatus,
  AdminOrderType,
  AdminPaymentMethod,
  AdminPaymentStatus,
  AdminRefundStatus,
  DroneDeliveryStage,
  RevenueServiceType,
} from "~/types/admin/reporting";
import i18n from "~/utils/i18n";

export interface BadgeMeta {
  label: string;
  /** Lớp Tailwind cho `Badge variant="outline"`. */
  style: string;
  icon: React.ElementType;
}

const NEUTRAL = "bg-secondary text-foreground border-border";
const MUTED = "bg-secondary text-muted-foreground border-border";
const GREEN =
  "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
const AMBER =
  "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20";
const BLUE = "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20";
const RED = "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20";
const VIOLET =
  "bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20";

/** Bảng tĩnh lưu khoá i18n; nhãn được dịch lúc gọi `…Meta` để theo ngôn ngữ hiện tại. */
interface MetaDef {
  labelKey: string;
  style: string;
  icon: React.ElementType;
}

function fallback(value: string | null | undefined): BadgeMeta {
  return { label: value || "—", style: NEUTRAL, icon: Clock };
}

function resolveMeta(
  table: Record<string, MetaDef>,
  value: string | null | undefined,
): BadgeMeta {
  const def = table[value ?? ""];
  if (!def) return fallback(value);
  return { label: i18n.t(def.labelKey), style: def.style, icon: def.icon };
}

// ============================================
// Đơn hàng
// ============================================

const ORDER_STATUS_META: Record<string, MetaDef> = {
  INITIALIZED: { labelKey: "shared.reportMeta.orderStatus.initialized", style: MUTED, icon: Clock },
  STORING: { labelKey: "shared.reportMeta.orderStatus.storing", style: BLUE, icon: Box },
  EXPIRED: { labelKey: "shared.reportMeta.orderStatus.expired", style: AMBER, icon: Timer },
  AWAITING_DISPATCH: { labelKey: "shared.reportMeta.orderStatus.awaitingDispatch", style: VIOLET, icon: DroneIcon },
  COMPLETED: { labelKey: "shared.reportMeta.orderStatus.completed", style: GREEN, icon: CheckCircle2 },
  CANCELED: { labelKey: "shared.reportMeta.orderStatus.canceled", style: RED, icon: XCircle },
  // Giá trị cũ còn sót trong dữ liệu lịch sử (luồng giặt ủi đã bỏ).
  RETURNED: { labelKey: "shared.reportMeta.orderStatus.returned", style: NEUTRAL, icon: PackageCheck },
  READY: { labelKey: "shared.reportMeta.orderStatus.ready", style: NEUTRAL, icon: PackageCheck },
  WAITING: { labelKey: "shared.reportMeta.orderStatus.waiting", style: NEUTRAL, icon: Hourglass },
  RESERVED: { labelKey: "shared.reportMeta.orderStatus.reserved", style: NEUTRAL, icon: Clock },
  COLLECTED: { labelKey: "shared.reportMeta.orderStatus.collected", style: NEUTRAL, icon: Package },
  PROCESSING: { labelKey: "shared.reportMeta.orderStatus.processing", style: NEUTRAL, icon: Clock },
};

/**
 * Nhãn trạng thái đơn. Lịch sử đơn drone ghi cả chặng giao (PICKUP_ASSIGNED, PICKED_UP, DROP_REPORTED,
 * READY_FOR_PICKUP…) vào cột trạng thái, nên mã không phải trạng thái đơn thì tra tiếp bảng chặng giao
 * thay vì hiện mã thô.
 */
export function orderStatusMeta(
  status: AdminOrderStatus | string | null | undefined,
): BadgeMeta {
  const key = status ?? "";
  if (!ORDER_STATUS_META[key] && DELIVERY_STAGE_META[key]) return resolveMeta(DELIVERY_STAGE_META, key);
  return resolveMeta(ORDER_STATUS_META, status);
}

const ORDER_TYPE_META: Record<string, MetaDef> = {
  SEND: { labelKey: "shared.reportMeta.orderType.send", style: BLUE, icon: Package },
  RENTAL: { labelKey: "shared.reportMeta.orderType.rental", style: VIOLET, icon: Box },
  DRONE_DELIVERY: { labelKey: "shared.reportMeta.orderType.droneDelivery", style: AMBER, icon: DroneIcon },
  STORAGE: { labelKey: "shared.reportMeta.orderType.storage", style: NEUTRAL, icon: Box },
};

export function orderTypeMeta(
  type: AdminOrderType | string | null | undefined,
): BadgeMeta {
  return resolveMeta(ORDER_TYPE_META, type);
}

const ORDER_PAYMENT_STATUS_META: Record<string, MetaDef> = {
  UNPAID: { labelKey: "shared.reportMeta.orderPaymentStatus.unpaid", style: AMBER, icon: Hourglass },
  PAID: { labelKey: "shared.reportMeta.orderPaymentStatus.paid", style: GREEN, icon: CheckCircle2 },
  REFUND_PENDING: { labelKey: "shared.reportMeta.orderPaymentStatus.refundPending", style: AMBER, icon: Clock },
  REFUNDED: { labelKey: "shared.reportMeta.orderPaymentStatus.refunded", style: VIOLET, icon: Undo2 },
};

export function orderPaymentStatusMeta(
  status: AdminOrderPaymentStatus | string | null | undefined,
): BadgeMeta {
  return resolveMeta(ORDER_PAYMENT_STATUS_META, status);
}

const DELIVERY_STAGE_META: Record<string, MetaDef> = {
  PICKUP_ASSIGNED: { labelKey: "shared.reportMeta.deliveryStage.pickupAssigned", style: VIOLET, icon: Route },
  PICKED_UP: { labelKey: "shared.reportMeta.deliveryStage.pickedUp", style: BLUE, icon: PackageCheck },
  AWAITING_DISPATCH: { labelKey: "shared.reportMeta.deliveryStage.awaitingDispatch", style: MUTED, icon: Hourglass },
  ACCEPTED: { labelKey: "shared.reportMeta.deliveryStage.accepted", style: NEUTRAL, icon: CheckCircle2 },
  LAUNCHING: { labelKey: "shared.reportMeta.deliveryStage.launching", style: BLUE, icon: DroneIcon },
  DEPARTED: { labelKey: "shared.reportMeta.deliveryStage.departed", style: BLUE, icon: DroneIcon },
  EN_ROUTE: { labelKey: "shared.reportMeta.deliveryStage.enRoute", style: BLUE, icon: DroneIcon },
  APPROACHING: { labelKey: "shared.reportMeta.deliveryStage.approaching", style: BLUE, icon: DroneIcon },
  ARRIVED: { labelKey: "shared.reportMeta.deliveryStage.arrived", style: GREEN, icon: CheckCircle2 },
  READY_FOR_PICKUP: { labelKey: "shared.reportMeta.deliveryStage.readyForPickup", style: GREEN, icon: PackageCheck },
  // Chặng kết thúc — backend đặt deliveryStage theo trạng thái đơn khi đơn drone đóng.
  CANCELED: { labelKey: "shared.reportMeta.deliveryStage.canceled", style: RED, icon: XCircle },
  // Chuyến bay không giao được hàng sau khi đã phóng; đơn đóng là CANCELED để hoàn tiền.
  FAILED: { labelKey: "shared.reportMeta.deliveryStage.failed", style: RED, icon: XCircle },
  COMPLETED: { labelKey: "shared.reportMeta.deliveryStage.completed", style: GREEN, icon: CheckCircle2 },
  EXPIRED: { labelKey: "shared.reportMeta.deliveryStage.expired", style: AMBER, icon: Timer },
  // Kiện bị báo rơi giữa chặng bay — máy trạng thái giao hàng dừng, chờ xử lý sự cố.
  DROP_REPORTED: { labelKey: "shared.reportMeta.deliveryStage.dropReported", style: RED, icon: AlertTriangle },
  // F1-G21 — điểm đường bay ghi khi drone thả hàng xong bay về trạm (RETURNING) và mốc nhật ký chặng về.
  RETURNING: { labelKey: "shared.reportMeta.deliveryStage.returning", style: AMBER, icon: DroneIcon },
  DRONE_RETURN: { labelKey: "shared.reportMeta.deliveryStage.returning", style: AMBER, icon: DroneIcon },
  // F1-G25 — mốc "drone đã về trạm" (đã có người / hệ thống xác nhận) ở cuối nhật ký vị trí bay.
  RETURNED_TO_STATION: { labelKey: "shared.reportMeta.deliveryStage.returnedToStation", style: GREEN, icon: DroneIcon },
};

export function deliveryStageMeta(
  stage: DroneDeliveryStage | string | null | undefined,
): BadgeMeta {
  return resolveMeta(DELIVERY_STAGE_META, stage);
}

// ============================================
// Thanh toán
// ============================================

const PAYMENT_STATUS_META: Record<string, MetaDef> = {
  PENDING: { labelKey: "shared.reportMeta.paymentStatus.pending", style: AMBER, icon: Clock },
  COMPLETED: { labelKey: "shared.reportMeta.paymentStatus.completed", style: GREEN, icon: CheckCircle2 },
  FAILED: { labelKey: "shared.reportMeta.paymentStatus.failed", style: RED, icon: XCircle },
};

export function paymentStatusMeta(
  status: AdminPaymentStatus | string | null | undefined,
): BadgeMeta {
  return resolveMeta(PAYMENT_STATUS_META, status);
}

// Kiểu Record<AdminPaymentMethod, …> bắt buộc có nhãn cho cả phương thức đã ngừng.
const PAYMENT_METHOD_META: Record<AdminPaymentMethod, MetaDef> = {
  SEPAY: { labelKey: "shared.reportMeta.paymentMethod.sepay", style: BLUE, icon: Landmark },
  CASH: { labelKey: "shared.reportMeta.paymentMethod.cash", style: NEUTRAL, icon: Banknote },
  // Đã ngừng — chỉ còn ở giao dịch cũ; giữ nhãn để lịch sử hiển thị đúng. `WALLET` là phương thức
  // đã gỡ khỏi sản phẩm: chỉ hiện là "Phương thức cũ", không nhắc tới ví.
  WALLET: { labelKey: "shared.reportMeta.paymentMethod.legacy", style: MUTED, icon: History },
  VNPAY: { labelKey: "shared.reportMeta.paymentMethod.vnpay", style: BLUE, icon: CreditCard },
  MOMO: { labelKey: "shared.reportMeta.paymentMethod.momo", style: VIOLET, icon: Smartphone },
};

export function paymentMethodMeta(
  method: AdminPaymentMethod | string | null | undefined,
): BadgeMeta {
  return resolveMeta(PAYMENT_METHOD_META, method);
}

const REFUND_STATUS_META: Record<string, MetaDef> = {
  COMPLETED: { labelKey: "shared.reportMeta.refundStatus.completed", style: GREEN, icon: Undo2 },
  PENDING: { labelKey: "shared.reportMeta.refundStatus.pending", style: AMBER, icon: Clock },
  REJECTED: { labelKey: "shared.reportMeta.refundStatus.rejected", style: RED, icon: XCircle },
  FAILED: { labelKey: "shared.reportMeta.refundStatus.failed", style: RED, icon: XCircle },
};

export function refundStatusMeta(
  status: AdminRefundStatus | string | null | undefined,
): BadgeMeta {
  return resolveMeta(REFUND_STATUS_META, status);
}

// ============================================
// Doanh thu
// ============================================

const REVENUE_SERVICE_META: Record<string, MetaDef> = {
  SEND: { labelKey: "shared.reportMeta.revenueService.send", style: BLUE, icon: Package },
  RENTAL: { labelKey: "shared.reportMeta.revenueService.rental", style: VIOLET, icon: Box },
  DRONE_DELIVERY: { labelKey: "shared.reportMeta.revenueService.droneDelivery", style: AMBER, icon: DroneIcon },
  OVERTIME_FEE: { labelKey: "shared.reportMeta.revenueService.overtimeFee", style: RED, icon: AlertTriangle },
  STORAGE: { labelKey: "shared.reportMeta.revenueService.storage", style: NEUTRAL, icon: Box },
  OTHER: { labelKey: "shared.reportMeta.revenueService.other", style: NEUTRAL, icon: Box },
  UNKNOWN: { labelKey: "shared.reportMeta.revenueService.unknown", style: MUTED, icon: AlertTriangle },
};

export function revenueServiceMeta(
  serviceType: RevenueServiceType | string | null | undefined,
): BadgeMeta {
  return resolveMeta(REVENUE_SERVICE_META, serviceType);
}

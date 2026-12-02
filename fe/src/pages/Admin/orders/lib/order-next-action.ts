import type { TFunction } from "i18next";

export interface OrderNextActionSource {
  status: string;
  type?: string | null;
  nextAction?: string | null;
  nextActionMessage?: string | null;
  paymentRequired?: boolean | null;
  paymentStatus?: string | null;
  fees?: { totalPrice?: number | null } | null;
  payment?: { paidAmount?: number | null; outstandingAmount?: number | null } | null;
}

export interface OrderNextActionViewSource {
  paidAmount?: number | null;
  amountDue?: number | null;
  totalPrice?: number | null;
}

const CLOSED_STATUSES = new Set(["COMPLETED", "CANCELED", "EXPIRED"]);

/**
 * Chuẩn hoá mã bước tiếp theo: nếu đơn ở `PAY_AND_DROP` nhưng thực tế đã thanh toán đủ
 * (không còn tiền phải thu), chuyển sang `DROP_ITEMS` để không nhắc khách đóng tiền lại.
 */
export function resolveEffectiveNextAction(
  order: OrderNextActionSource,
  view?: OrderNextActionViewSource | null,
): string | null {
  if (CLOSED_STATUSES.has(order.status)) return null;
  if (!order.nextAction || order.nextAction === "DONE") return null;

  if (order.nextAction !== "PAY_AND_DROP") {
    return order.nextAction;
  }

  const due = view?.amountDue ?? order.payment?.outstandingAmount ?? null;
  const paid = view?.paidAmount ?? order.payment?.paidAmount ?? null;
  const total = view?.totalPrice ?? order.fees?.totalPrice ?? null;

  const hasPositiveDue = due !== null && due !== undefined && Number(due) > 0;
  const noPaymentDue =
    !hasPositiveDue &&
    (order.paymentStatus === "PAID" ||
      order.paymentRequired === false ||
      (due !== null && due !== undefined && Number(due) <= 0) ||
      (total !== null && total !== undefined && Number(total) <= 0) ||
      (paid !== null && paid !== undefined && total !== null && total !== undefined && Number(paid) >= Number(total)));

  return noPaymentDue ? "DROP_ITEMS" : order.nextAction;
}

/** Dịch bước tiếp theo sang văn bản hiển thị cho cả banner đầu trang và thẻ kiện hàng. */
export function formatOrderNextAction(
  order: OrderNextActionSource,
  view: OrderNextActionViewSource | null | undefined,
  t: TFunction,
): string | null {
  const code = resolveEffectiveNextAction(order, view);
  if (!code) return null;
  return t(
    order.type === "RENTAL"
      ? [`admin.orders.nextAction.rental.${code}`, `admin.orders.nextAction.${code}`]
      : `admin.orders.nextAction.${code}`,
    { defaultValue: order.nextActionMessage ?? code },
  );
}

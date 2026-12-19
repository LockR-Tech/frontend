import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, ArrowRightLeft, ClipboardList, CreditCard, ExternalLink, KeyRound, Package, ShieldCheck, Star, Undo2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import {
  LabelValue,
  MetaBadge,
  orderPaymentStatusMeta,
  paymentMethodMeta,
  paymentStatusMeta,
  refundStatusMeta,
} from "~/components/shared/reporting";
import { formatDateTime } from "~/lib/datetime";
import { cleanReason, formatRefundPercent, getRefundRateInfo } from "~/lib/refund-history";
import { formatCurrency, formatNumber } from "~/lib/report-format";
import type { DroneOrderTracking } from "~/stores/apis/admin/droneOrders";
import type { LockerReportResponse, RepairLogResponse } from "~/stores/apis/admin/lockerOps";
import type {
  AdminOrder,
  AdminPayment,
  AdminRefund,
  CustomerOrderParcel,
  CustomerOrderView,
} from "~/types/admin/reporting";
import { CANCEL_REASON_LABELS, PARCEL_CATEGORY_LABELS, routeDistance } from "../../drone-orders/format";
import { formatOrderNextAction } from "../lib/order-next-action";
import { DronePaymentCodes } from "./DroneOrderSections";

// Các khối giúp trang chi tiết đơn admin hiện đúng những gì khách thấy trên app (màn "Chi tiết đơn"):
// đọc `GET /api/orders/{id}` (cùng response app khách nhận) và giao dịch/hoàn tiền của đơn ở payment-service.

const money = (value: number | null | undefined) =>
  value === null || value === undefined ? null : formatCurrency(value);
const at = (value: string | null | undefined) => (value ? formatDateTime(value) : null);

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
  );
}

/**
 * Mốc chính của đơn theo từng loại (tủ/ô ở khối "Tủ & ô", người gửi/nhận ở khối "Khách hàng"):
 * - Thuê ô: thời gian thuê, hết giờ thuê, lúc bỏ đồ vào ô.
 * - Gửi hàng: thời gian giữ hàng, hạn người nhận lấy, lúc người gửi bỏ hàng.
 * - Giao bằng drone: hạn lấy hàng ở tủ nhận, tủ gửi và quãng bay.
 * Dòng phụ (hẹn nhận, người nhận lấy lúc, hoàn tất, nhắc lấy hàng, địa chỉ giao) chỉ hiện khi có dữ liệu.
 */
export function OrderInfoCard({
  order,
  view,
  drone,
}: {
  order: AdminOrder;
  view: CustomerOrderView | null;
  drone?: DroneOrderTracking | null;
}) {
  const { t } = useTranslation();
  const isRental = order.type === "RENTAL";
  const isDrone = order.type === "DRONE_DELIVERY";
  const isSend = !isRental && !isDrone;
  const overdue = Number(view?.pickupOvertimeFee ?? 0) > 0;
  const delegateAt = view?.delegatedAt ?? order.delegate?.delegatedAt ?? null;
  const delegateName = view?.delegateName ?? order.delegate?.name ?? null;
  const delegatePhone = view?.delegatePhone ?? order.delegate?.phone ?? null;
  const delegateNote = view?.delegateNote ?? order.delegate?.note ?? null;
  const delegated = Boolean(delegateAt);
  const droppedAt = view?.parcelDroppedAt ?? order.parcelDroppedAt ?? view?.dropOpenedAt ?? order.dropOpenedAt;
  const dropOpenedAt = view?.dropOpenedAt ?? order.dropOpenedAt;
  const parcelDroppedAt = view?.parcelDroppedAt ?? order.parcelDroppedAt;
  const pendingExtHours = view?.pendingExtensionHours ?? order.pendingExtensionHours ?? 0;
  const pendingExtFee = view?.pendingExtensionFee ?? order.pendingExtensionFee ?? 0;
  const extendedHours = view?.extendedHours ?? order.extendedHours ?? 0;
  const initialDurationHours =
    view?.initialDurationHours ??
    order.initialDurationHours ??
    (extendedHours > 0 && order.rentalDurationHours != null && order.rentalDurationHours >= extendedHours
      ? order.rentalDurationHours - extendedHours
      : null);
  const intendedReceive = view?.intendedReceiveAt ?? order.intendedReceiveAt;
  const deliveryAddress = view?.deliveryAddress ?? order.deliveryAddress;
  const deadlineLabel = isRental
    ? t("admin.orders.detail.view.rentalEnd")
    : isDrone
      ? t("admin.orders.detail.view.droneDeadline")
      : t("admin.orders.detail.view.sendDeadline");

  return (
    <Card data-tour="order-detail-info">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ClipboardList className="h-4 w-4" />
          {t("admin.orders.detail.view.title")}
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.view.subtitle")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <LabelValue label={t("admin.orders.detail.view.createdAt")}>{at(order.createdAt)}</LabelValue>
          {(isRental || (isSend && order.rentalDurationHours != null)) &&
            (extendedHours > 0 && initialDurationHours != null ? (
              <>
                <LabelValue label={t("admin.orders.detail.view.initialHours")}>
                  {t("admin.orders.detail.parcel.hours", { hours: formatNumber(initialDurationHours) })}
                </LabelValue>
                <LabelValue label={t("admin.orders.detail.view.extendedHours")}>
                  {t("admin.orders.detail.view.extendedHoursValue", { hours: formatNumber(extendedHours) })}
                </LabelValue>
                <LabelValue
                  label={
                    isRental
                      ? t("admin.orders.detail.view.totalRentalHours")
                      : t("admin.orders.detail.view.totalHoldHours")
                  }
                >
                  {order.rentalDurationHours !== null && order.rentalDurationHours !== undefined
                    ? t("admin.orders.detail.parcel.hours", { hours: formatNumber(order.rentalDurationHours) })
                    : null}
                </LabelValue>
              </>
            ) : (
              <LabelValue
                label={isRental ? t("admin.orders.detail.view.rentalHours") : t("admin.orders.detail.view.holdHours")}
              >
                {order.rentalDurationHours !== null && order.rentalDurationHours !== undefined
                  ? t("admin.orders.detail.parcel.hours", { hours: formatNumber(order.rentalDurationHours) })
                  : null}
              </LabelValue>
            ))}
          <LabelValue label={deadlineLabel}>{at(order.pickupDeadline)}</LabelValue>
          {pendingExtHours > 0 && (
            <LabelValue label={t("admin.orders.detail.view.pendingExtension")}>
              <span className="text-amber-600 dark:text-amber-400">
                {t("admin.orders.detail.view.pendingExtensionValue", {
                  hours: formatNumber(pendingExtHours),
                  fee: formatCurrency(pendingExtFee),
                })}
              </span>
            </LabelValue>
          )}
          {!isDrone && (
            <LabelValue
              label={isRental ? t("admin.orders.detail.view.rentalDroppedAt") : t("admin.orders.detail.view.sendDroppedAt")}
            >
              {droppedAt
                ? at(droppedAt)
                : order.status === "INITIALIZED"
                  ? t("admin.orders.detail.view.notDroppedYet")
                  : null}
            </LabelValue>
          )}
          {!isDrone && dropOpenedAt && parcelDroppedAt && dropOpenedAt !== parcelDroppedAt && (
            <LabelValue label={t("admin.orders.detail.view.dropOpenedAt")}>{at(dropOpenedAt)}</LabelValue>
          )}
          {isSend && intendedReceive && (
            <LabelValue label={t("admin.orders.detail.view.intendedReceive")}>{at(intendedReceive)}</LabelValue>
          )}
          {order.returnedAt && (
            <LabelValue label={t("admin.orders.detail.view.returnedAt")}>{at(order.returnedAt)}</LabelValue>
          )}
          {!isRental && order.receiveAt && (
            <LabelValue label={t("admin.orders.detail.view.receivedAt")}>{at(order.receiveAt)}</LabelValue>
          )}
          {order.completedAt && (
            <LabelValue label={t("admin.orders.detail.view.completedAt")}>{at(order.completedAt)}</LabelValue>
          )}
          {order.lastReminderAt && (
            <LabelValue label={t("admin.orders.detail.view.lastReminder")}>{at(order.lastReminderAt)}</LabelValue>
          )}
          {(order.staff || order.staffId != null) && (
            <LabelValue label={t("admin.orders.detail.view.staff")}>
              {order.staff?.fullName ?? `#${order.staffId}`}
              {order.staff?.phoneNumber ? ` · ${order.staff.phoneNumber}` : ""}
            </LabelValue>
          )}
          {deliveryAddress && (
            <LabelValue label={t("admin.orders.detail.view.deliveryAddress")}>{deliveryAddress}</LabelValue>
          )}
        </div>

        {overdue && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 rounded-lg border border-amber-300/60 bg-amber-50/60 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <LabelValue label={t("admin.orders.detail.view.overtimeFee")}>{money(view?.pickupOvertimeFee)}</LabelValue>
            <LabelValue label={t("admin.orders.detail.view.overtimeRate")}>
              {view?.overtimeRatePerHour !== null && view?.overtimeRatePerHour !== undefined
                ? t("admin.orders.detail.view.perHour", { amount: formatCurrency(view.overtimeRatePerHour) })
                : null}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.view.accessBlock")}>
              {view?.accessBlockReason
                ? t(`admin.orders.detail.view.block.${view.accessBlockReason}`, { defaultValue: view.accessBlockReason })
                : t("admin.orders.detail.view.block.none")}
            </LabelValue>
          </div>
        )}

        {/* Người nhận ở khối "Khách hàng"; ở đây chỉ còn phần ủy quyền lấy hộ (nếu có). */}
        {!isRental && delegated && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3">
            <LabelValue label={t("admin.orders.detail.view.delegate")}>
              {[delegateName, delegatePhone].filter(Boolean).join(" · ") || null}
            </LabelValue>
            {delegateNote && (
              <LabelValue label={t("admin.orders.detail.view.delegateNote")}>{delegateNote}</LabelValue>
            )}
            <LabelValue label={t("admin.orders.detail.view.delegatedAt")}>{at(delegateAt)}</LabelValue>
          </div>
        )}

        {isDrone && (
          <>
            <Separator />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <LabelValue label={t("admin.orders.detail.view.sourceLocker")}>
                {drone?.sourceLocker?.name ?? order.drone?.sourceLocker?.name ?? order.sourceLocker?.name}
              </LabelValue>
              <LabelValue label={t("admin.orders.detail.view.routeDistance")}>
                {routeDistance(view?.routeDistanceMeters ?? drone?.routeDistanceMeters)}
              </LabelValue>
            </div>
          </>
        )}

        {(view?.deliveryBlockReasonLabel || view?.failureReasonLabel || view?.parcelReturnedAt || view?.boxIncidentOpenedAt) && (
          <>
            <Separator />
            <SectionLabel>{t("admin.orders.detail.view.incidents")}</SectionLabel>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {view?.deliveryBlockReasonLabel && (
                <LabelValue label={t("admin.orders.detail.view.blocked")}>
                  {view.deliveryBlockReasonLabel}
                  {view.deliveryBlockedAt ? ` · ${formatDateTime(view.deliveryBlockedAt)}` : ""}
                </LabelValue>
              )}
              {view?.failureReasonLabel && (
                <LabelValue label={t("admin.orders.detail.view.failed")}>
                  {view.failureReasonLabel}
                  {view.failedAt ? ` · ${formatDateTime(view.failedAt)}` : ""}
                </LabelValue>
              )}
              {view?.parcelReturnedAt && (
                <LabelValue label={t("admin.orders.detail.view.parcelReturned")}>{at(view.parcelReturnedAt)}</LabelValue>
              )}
              {view?.boxIncidentOpenedAt && (
                <LabelValue label={t("admin.orders.detail.view.boxIncident")}>{at(view.boxIncidentOpenedAt)}</LabelValue>
              )}
            </div>
          </>
        )}

        {view?.milestones && view.milestones.length > 0 && (
          <>
            <Separator />
            <SectionLabel>{t("admin.orders.detail.view.milestones")}</SectionLabel>
            <ol className="space-y-1.5">
              {view.milestones.map((m, index) => (
                <li key={`${m.code}-${index}`} className="flex justify-between gap-3 text-sm">
                  <span>{m.label}</span>
                  <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">{at(m.occurredAt)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Đơn còn dùng được mã mở ô không — giống điều kiện app khách hiện khối PIN. */
function pinUsable(order: AdminOrder, view: CustomerOrderView | null) {
  if (view?.accessBlockReason) return false;
  if (order.type === "DRONE_DELIVERY") return order.deliveryStage === "READY_FOR_PICKUP" && order.status !== "COMPLETED";
  return order.status === "STORING" || order.status === "RETURNED" || (order.type === "RENTAL" && order.status === "INITIALIZED");
}

/** Mã lấy hàng: PIN + QR mở ô ở tủ, và mã khách đọc cho KTV khi lấy hàng drone tận nhà. */
export function PickupCodeCard({
  order,
  view,
  drone,
}: {
  order: AdminOrder;
  view: CustomerOrderView | null;
  drone?: DroneOrderTracking | null;
}) {
  const { t } = useTranslation();
  const pin = view?.pinCode ?? order.pinCode;
  const qr = view?.qrToken ?? order.qrToken;
  const homePickupCode = view?.dronePickupCode ?? null;
  const closed = ["COMPLETED", "CANCELED", "EXPIRED"].includes(order.status);
  const usable = pin ? pinUsable(order, view) : false;
  const receiverAccountId = order.receiver?.userId ?? order.receiverUserId ?? order.receiverId;
  const isSelfRecipient = order.userId != null && receiverAccountId != null && order.userId === receiverAccountId;
  const delegateAt = view?.delegatedAt ?? order.delegate?.delegatedAt ?? null;
  const delegateName = view?.delegateName ?? order.delegate?.name ?? null;
  const delegatePhone = view?.delegatePhone ?? order.delegate?.phone ?? null;
  const isHandedOverSend =
    (order.type === "SEND" || order.type === "DRONE_DELIVERY") &&
    order.status === "STORING" &&
    (!isSelfRecipient || Boolean(delegateAt));
  const holder = delegateAt
    ? t("admin.orders.detail.code.holderDelegate", { name: delegateName ?? delegatePhone ?? "" })
    : order.type === "RENTAL"
      ? t("admin.orders.detail.code.holderRenter")
      : t("admin.orders.detail.code.holderReceiver");
  const channels = [
    order.receiver?.email ?? view?.receiverEmail ? `Email (${order.receiver?.email ?? view?.receiverEmail})` : null,
    order.receiver?.phone ?? view?.receiverPhone ? `SMS (${order.receiver?.phone ?? view?.receiverPhone})` : null,
    receiverAccountId ? "App Lock.R" : null,
  ].filter(Boolean);

  return (
    <Card data-tour="order-detail-pickup-code">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <KeyRound className="h-4 w-4" />
          {t("admin.orders.detail.code.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {pin ? (
          <>
            <div className="flex items-start gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex gap-1.5">
                  {pin.split("").map((digit, index) => (
                    <span
                      key={index}
                      className="flex h-10 w-8 items-center justify-center rounded-md border bg-muted/40 font-mono text-lg font-bold"
                    >
                      {digit}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">{holder}</p>
                {isHandedOverSend && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    {t("admin.orders.detail.code.creatorCannotOpen")}
                  </p>
                )}
                <p
                  className={
                    usable
                      ? "text-xs font-medium text-emerald-600 dark:text-emerald-400"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {usable
                    ? t("admin.orders.detail.code.usable")
                    : closed
                      ? t("admin.orders.detail.code.closed")
                      : view?.accessBlockReason
                        ? t("admin.orders.detail.code.blocked", {
                            reason: t(`admin.orders.detail.view.block.${view.accessBlockReason}`, {
                              defaultValue: view.accessBlockReason,
                            }),
                          })
                        : t("admin.orders.detail.code.notYet")}
                </p>
              </div>
              {qr && (
                <div className="ml-auto shrink-0 rounded-md border bg-white p-1.5">
                  <QRCodeSVG value={qr} size={96} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <LabelValue label={t("admin.orders.detail.locker.pinIssuedAt")}>{at(order.pinCodeIssuedAt)}</LabelValue>
              <LabelValue label={t("admin.orders.detail.code.qrNote")}>{qr ? t("admin.orders.detail.code.qrSigned") : null}</LabelValue>
              {order.type !== "RENTAL" && channels.length > 0 && (
                <LabelValue label={t("admin.orders.detail.code.deliveryChannels")} className="col-span-2">
                  {channels.join(" · ")}
                </LabelValue>
              )}
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {order.status === "EXPIRED"
              ? t("admin.orders.detail.code.inStorage")
              : closed
                ? t("admin.orders.detail.code.revoked")
                : t("admin.orders.detail.code.none")}
          </p>
        )}

        {order.type === "DRONE_DELIVERY" && (
          <>
            <Separator />
            <div data-tour="order-detail-home-code">
              <LabelValue label={t("admin.orders.detail.code.homePickup")} mono>
                {homePickupCode ? (
                  <span className="text-base font-bold tracking-widest">{homePickupCode}</span>
                ) : drone?.pickup ? (
                  t("admin.orders.detail.code.homePickupUsed")
                ) : null}
              </LabelValue>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentRow({ payment, index, total }: { payment: AdminPayment; index: number; total: number }) {
  const { t } = useTranslation();
  // Mã thanh toán / nội dung chuyển khoản mở thẳng chi tiết lần thanh toán đó ở trang Thanh toán.
  const paymentLink = `/admin/payments?paymentId=${payment.id}`;
  const linkClass = "inline-flex items-center gap-1 text-primary hover:underline break-all";
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        {total > 1 && <span className="text-xs font-semibold">{t("admin.orders.detail.payment.attempt", { n: index + 1 })}</span>}
        <MetaBadge meta={paymentStatusMeta(payment.status)} hideIcon />
        <MetaBadge meta={paymentMethodMeta(payment.method)} hideIcon />
        <span className="ml-auto text-sm font-semibold">{formatCurrency(payment.amount)}</span>
      </div>
      {payment.description && <p className="text-xs text-muted-foreground">{payment.description}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <LabelValue label={t("admin.droneOrders.fields.paymentReference")} mono>
          {payment.referenceId ? (
            <Link to={paymentLink} className={linkClass} data-tour="order-detail-payment-link">
              {payment.referenceId}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </Link>
          ) : null}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.fields.transactionId")} mono>{payment.referenceTransactionId}</LabelValue>
        <LabelValue label={t("admin.orders.detail.payment.createdAt")} mono>{at(payment.createdAt)}</LabelValue>
        <LabelValue label={t("admin.droneOrders.fields.paidAt")} mono>{at(payment.paidAt)}</LabelValue>
        {payment.content && (
          <LabelValue label={t("admin.orders.detail.payment.transferContent")} mono className="sm:col-span-2">
            <Link to={paymentLink} className={linkClass}>
              {payment.content}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </Link>
          </LabelValue>
        )}
        {Number(payment.refundedAmount ?? 0) > 0 && (
          <LabelValue label={t("admin.orders.detail.payment.refunded")}>{formatCurrency(payment.refundedAmount)}</LabelValue>
        )}
      </div>
    </div>
  );
}

function RefundRow({ refund }: { refund: AdminRefund }) {
  const { t } = useTranslation();
  const rateInfo = getRefundRateInfo(refund);
  const pctLabel = formatRefundPercent(rateInfo.percent);
  const reasonText = cleanReason(refund.reason);
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Undo2 className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold">{t("admin.orders.detail.payment.refundNo", { id: refund.id })}</span>
        <MetaBadge meta={refundStatusMeta(refund.status)} hideIcon />
        <div className="ml-auto flex items-center gap-1.5">
          {pctLabel && (
            <span className="inline-flex items-center rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0 text-[10px] font-mono font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              {pctLabel}
            </span>
          )}
          <span className="text-sm font-semibold">{formatCurrency(refund.amount)}</span>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <LabelValue label={t("admin.orders.detail.payment.refundReason")}>{reasonText || null}</LabelValue>
        <LabelValue label={t("admin.droneOrders.fields.transactionId")} mono>{refund.transactionId}</LabelValue>
        <LabelValue label={t("admin.orders.detail.payment.refundRequestedAt")} mono>{at(refund.requestedAt)}</LabelValue>
        <LabelValue label={t("admin.orders.detail.payment.refundProcessedAt")} mono>{at(refund.processedAt)}</LabelValue>
      </div>
    </div>
  );
}

/**
 * Thanh toán đầy đủ: tình trạng thu, số đã thu/còn phải thu/đã hoàn (như app khách), từng lần thanh
 * toán (mã thanh toán, mã giao dịch ngân hàng, nội dung chuyển khoản) và từng phiếu hoàn tiền.
 */
export function PaymentFullCard({
  order,
  view,
  drone,
  payments,
  paymentsError,
  refunds,
}: {
  order: AdminOrder;
  view: CustomerOrderView | null;
  drone?: DroneOrderTracking | null;
  payments: AdminPayment[] | null;
  paymentsError: boolean;
  refunds: AdminRefund[];
}) {
  const { t } = useTranslation();
  const summary = order.payment;
  const total = Number(view?.totalPrice ?? order.totalPrice ?? 0);
  const paid = view?.paidAmount ?? summary?.paidAmount ?? null;
  const due = view?.amountDue ?? summary?.outstandingAmount ?? null;
  const list = payments ?? [];
  const hasDroneCodes = Boolean(drone && (drone.paymentMethod || drone.paymentReference || drone.paymentTransactionId));
  const noTransaction = payments !== null && list.length === 0;

  return (
    <Card data-tour="order-detail-payment">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <CreditCard className="h-4 w-4" />
          {t("common.payment")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <MetaBadge meta={orderPaymentStatusMeta(order.paymentStatus)} />
          {(order.paymentRequired === false || order.paymentStatus === "PAID") && !(Number(due ?? 0) > 0) && (
            <span className="text-[11px] text-muted-foreground">{t("admin.orders.detail.payment.noMoreDue")}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <LabelValue label={t("admin.orders.detail.payment.orderTotal")}>{formatCurrency(total)}</LabelValue>
          <LabelValue label={t("admin.orders.detail.payment.paid")}>{money(paid)}</LabelValue>
          <LabelValue label={t("admin.orders.detail.payment.outstanding")}>
            {due !== null ? (
              <span className={Number(due) > 0 ? "text-amber-600 dark:text-amber-400" : undefined}>
                {formatCurrency(due)}
              </span>
            ) : null}
          </LabelValue>
          {Number(summary?.refundedAmount ?? 0) > 0 && (
            <LabelValue label={t("admin.orders.detail.payment.refunded")}>{money(summary?.refundedAmount)}</LabelValue>
          )}
          <LabelValue label={t("admin.droneOrders.fields.paidAt")} mono>{at(view?.paidAt ?? order.paidAt)}</LabelValue>
          <LabelValue label={t("admin.orders.detail.payment.paymentCount")}>
            {payments !== null ? formatNumber(list.length) : summary ? formatNumber(summary.paymentCount) : null}
          </LabelValue>
          {/* Bảng danh sách gộp phương thức vào cột trạng thái — chi tiết luôn ghi rõ, kể cả khi không tải được giao dịch. */}
          {summary?.lastPaidMethod && (
            <LabelValue label={t("admin.orders.detail.payment.lastMethod")}>
              {paymentMethodMeta(summary.lastPaidMethod).label}
            </LabelValue>
          )}
          {Number(view?.pointsUsed ?? order.pointsUsed ?? 0) > 0 && (
            <LabelValue label={t("admin.orders.detail.fees.pointsDiscount")} className="col-span-2">
              <span>
                − {formatCurrency(view?.pointsDiscount ?? order.pointsDiscount ?? 0)} (
                {t("admin.orders.detail.fees.pointsUsed", { points: formatNumber(view?.pointsUsed ?? order.pointsUsed ?? 0) })})
                {order.pointsRefundedAt && (
                  <span className="ml-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                    · {t("admin.orders.detail.fees.pointsRefundedAt", { time: formatDateTime(order.pointsRefundedAt) })}
                  </span>
                )}
              </span>
            </LabelValue>
          )}
          {(view?.pendingExtensionHours ?? order.pendingExtensionHours ?? 0) > 0 && (
            <LabelValue label={t("admin.orders.detail.view.pendingExtension")} className="col-span-2">
              <span className="text-amber-600 dark:text-amber-400">
                {t("admin.orders.detail.view.pendingExtensionValue", {
                  hours: formatNumber(view?.pendingExtensionHours ?? order.pendingExtensionHours ?? 0),
                  fee: formatCurrency(view?.pendingExtensionFee ?? order.pendingExtensionFee ?? 0),
                })}
              </span>
            </LabelValue>
          )}
        </div>

        {/* Mã thanh toán drone chỉ cần khi không tải được danh sách giao dịch (danh sách đã có đủ mã). */}
        {hasDroneCodes && drone && (paymentsError || list.length === 0) && (
          <>
            <Separator />
            <DronePaymentCodes drone={drone} />
          </>
        )}

        <Separator />
        {paymentsError ? (
          <p className="text-xs text-muted-foreground">{t("admin.orders.detail.payment.unavailable")}</p>
        ) : noTransaction ? (
          <p className="text-xs text-muted-foreground">
            {total === 0 || (order.paymentStatus === "PAID" && Number(paid ?? 0) === 0)
              ? t("admin.orders.detail.payment.freeOrder")
              : t("admin.orders.detail.payment.noPayments")}
          </p>
        ) : (
          <div className="space-y-2" data-tour="order-detail-transactions">
            <SectionLabel>{t("admin.orders.detail.payment.transactions")}</SectionLabel>
            {list.map((payment, index) => (
              <PaymentRow key={payment.id} payment={payment} index={index} total={list.length} />
            ))}
          </div>
        )}

        {refunds.length > 0 && (
          <div className="space-y-2" data-tour="order-detail-refunds">
            <SectionLabel>{t("admin.orders.detail.payment.refunds")}</SectionLabel>
            {refunds.map((refund) => (
              <RefundRow key={refund.id} refund={refund} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function categoryLabel(category: string | null | undefined, t: (key: string) => string) {
  if (!category) return null;
  return PARCEL_CATEGORY_LABELS[category] ? t(PARCEL_CATEGORY_LABELS[category]) : category;
}

/** Các dòng "Kiện hàng" giống app khách (`orderParcelRows`). */
export function ParcelRows({ parcel }: { parcel: CustomerOrderParcel | null }) {
  const { t } = useTranslation();
  if (!parcel) {
    return <p className="text-xs text-muted-foreground">{t("admin.orders.detail.parcel.notDeclared")}</p>;
  }
  const weight =
    parcel.weightGrams !== null && parcel.weightGrams !== undefined
      ? `${formatNumber(parcel.weightGrams)} g`
      : parcel.actualWeight !== null && parcel.actualWeight !== undefined
        ? `${formatNumber(parcel.actualWeight)} ${parcel.weightUnit ?? ""}`.trim()
        : null;
  const size =
    parcel.lengthCm && parcel.widthCm && parcel.heightCm
      ? `${parcel.lengthCm} × ${parcel.widthCm} × ${parcel.heightCm} cm`
      : null;
  // Chỉ hiện dòng khách có khai; đơn gửi hàng thường chỉ có mô tả.
  const rows = [
    { key: "category", label: t("admin.orders.detail.parcel.category"), value: categoryLabel(parcel.category, t) },
    { key: "weight", label: t("admin.orders.detail.parcel.weight"), value: weight },
    { key: "size", label: t("admin.orders.detail.parcel.size"), value: size },
    {
      key: "fragile",
      label: t("admin.orders.detail.parcel.fragile"),
      value:
        parcel.fragile === null || parcel.fragile === undefined
          ? null
          : parcel.fragile
            ? t("admin.orders.detail.parcel.fragileYes")
            : t("admin.orders.detail.parcel.fragileNo"),
    },
    { key: "declaredValue", label: t("admin.orders.detail.parcel.declaredValue"), value: money(parcel.declaredValue) },
    { key: "prohibited", label: t("admin.orders.detail.parcel.prohibitedDeclared"), value: at(parcel.prohibitedItemsDeclaredAt) },
  ].filter((row) => row.value);
  if (!parcel.description && rows.length === 0) return null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      {parcel.description && (
        <LabelValue label={t("admin.orders.detail.parcel.description")} className="col-span-2 md:col-span-3">
          {parcel.description}
        </LabelValue>
      )}
      {rows.map((row) => (
        <LabelValue key={row.key} label={row.label}>
          {row.value}
        </LabelValue>
      ))}
    </div>
  );
}

/**
 * "Kiện hàng & ghi chú" cho đơn gửi hàng / thuê ô: khai báo kiện như app khách, đồ gửi kèm, ghi chú, bước
 * tiếp theo (khi đơn còn mở), lý do huỷ. Dòng không có dữ liệu thì ẩn; không còn gì thì ẩn cả khối.
 * Loại dịch vụ không lặp lại ở đây vì đã có ở băng trạng thái.
 */
export function ParcelNotesCard({ order, view }: { order: AdminOrder; view: CustomerOrderView | null }) {
  const { t } = useTranslation();
  const rawParcel = view?.parcel ?? order.parcel ?? null;
  const parcel =
    rawParcel &&
    (rawParcel.description ||
      rawParcel.category ||
      rawParcel.weightGrams != null ||
      rawParcel.actualWeight != null ||
      rawParcel.lengthCm ||
      rawParcel.fragile != null ||
      rawParcel.declaredValue != null ||
      rawParcel.prohibitedItemsDeclaredAt)
      ? rawParcel
      : null;
  const customerNote = view?.customerNote ?? order.customerNote;
  const nextAction = formatOrderNextAction(order, view, t);
  const cancelReason =
    order.cancelReason !== null && order.cancelReason !== undefined
      ? CANCEL_REASON_LABELS[order.cancelReason]
        ? t(CANCEL_REASON_LABELS[order.cancelReason])
        : t("admin.orders.detail.parcel.cancelReasonCode", { code: order.cancelReason })
      : null;
  const measured = order.actualWeight !== null && order.actualWeight !== undefined && Number(order.actualWeight) > 0;
  const lines = order.orderDetails ?? [];
  const notes = [
    customerNote ? { key: "customerNote", label: t("admin.orders.detail.parcel.customerNote"), value: customerNote } : null,
    order.staffNote ? { key: "staffNote", label: t("admin.orders.detail.parcel.staffNote"), value: order.staffNote } : null,
    nextAction ? { key: "nextAction", label: t("admin.orders.detail.parcel.nextAction"), value: nextAction } : null,
    cancelReason ? { key: "cancelReason", label: t("admin.orders.detail.parcel.cancelReason"), value: cancelReason } : null,
  ].filter((row): row is { key: string; label: string; value: string } => row !== null);

  if (!parcel && !measured && lines.length === 0 && notes.length === 0) return null;

  return (
    <Card data-tour="order-detail-parcel">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Package className="h-4 w-4" />
          {t("admin.orders.detail.parcel.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {parcel && <ParcelRows parcel={parcel} />}

        {measured && (
          <LabelValue label={t("admin.orders.detail.parcel.measuredWeight")}>
            {`${formatNumber(order.actualWeight)} ${order.weightUnit ?? ""}`}
          </LabelValue>
        )}

        {lines.length > 0 && (
          <div className="space-y-2">
            <SectionLabel>{t("admin.orders.detail.parcel.services")}</SectionLabel>
            {/* `price` của dòng đã là thành tiền (đơn giá × số lượng) — không nhân lại. */}
            {lines.map((line, index) => (
              <div
                key={`${line.serviceId ?? "line"}-${index}`}
                className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 p-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">
                    {line.description || t("admin.orders.detail.parcel.noDescription")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("admin.orders.detail.parcel.quantity", { quantity: formatNumber(line.quantity) })}
                  </p>
                </div>
                <span className="font-medium shrink-0">{formatCurrency(line.price)}</span>
              </div>
            ))}
          </div>
        )}

        {notes.length > 0 && (
          <>
            {(parcel || measured || lines.length > 0) && <Separator />}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {notes.map((row) => (
                <LabelValue key={row.key} label={row.label}>
                  {row.value}
                </LabelValue>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Snapshot quy tắc xử lý sự cố đóng băng lúc tạo đơn drone — Admin đối chiếu khi giải quyết bồi thường. */
export function IncidentPolicyCard({ order }: { order: AdminOrder }) {
  const { t } = useTranslation();
  const policy = order.incidentPolicy;
  if (!policy) return null;
  const yesNo = (v: boolean | null | undefined) =>
    v == null ? null : v ? t("admin.orders.detail.policy.yes") : t("admin.orders.detail.policy.no");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="h-4 w-4" />
          {t("admin.orders.detail.policy.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-sm">
        <LabelValue label={t("admin.orders.detail.policy.version")} mono>
          {policy.version}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.sla")}>
          {policy.recoverySlaHours != null
            ? t("admin.orders.detail.policy.slaHours", { hours: formatNumber(policy.recoverySlaHours) })
            : null}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.compensation")} className="col-span-2">
          {policy.compensationEnabled
            ? t("admin.orders.detail.policy.enabled", {
                rate: formatNumber((policy.compensationRate ?? 0) * 100),
                cap: formatCurrency(policy.compensationCap ?? 0),
              })
            : t("admin.orders.detail.policy.disabled")}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.freeRedelivery")}>
          {yesNo(policy.freeRedelivery)}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.refundShipping")}>
          {yesNo(policy.refundShippingFee)}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.approvalRequired")}>
          {yesNo(policy.approvalRequired)}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.policy.disputeAllowed")}>
          {yesNo(policy.disputeAllowed)}
        </LabelValue>
      </CardContent>
    </Card>
  );
}

/** Đánh giá của khách gắn với đơn này (Admin xem tổng hợp ngay trên chi tiết đơn). */
export function FeedbackComplaintsCard({ order }: { order: AdminOrder }) {
  const { t } = useTranslation();
  const rating = order.rating;
  if (!rating) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Star className="h-4 w-4" />
          {t("admin.orders.detail.feedback.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="space-y-1.5 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {t("admin.orders.detail.feedback.rating")}:{" "}
              {t("admin.orders.detail.feedback.stars", { stars: rating.rating })}
            </span>
            <span className="text-xs text-muted-foreground">
              {rating.resolved
                ? t("admin.orders.detail.feedback.resolved")
                : t("admin.orders.detail.feedback.pending")}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {rating.comment || t("admin.orders.detail.feedback.noComment")}
          </p>
          {rating.adminReply && (
            <p className="rounded bg-muted/50 px-2.5 py-1.5 text-xs">
              <span className="font-medium">{t("admin.orders.detail.feedback.adminReply")}:</span>{" "}
              {rating.adminReply}
            </p>
          )}
          <Link
            to={`/admin/feedback/${rating.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {t("admin.orders.detail.feedback.viewDetail")}
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export interface BoxRelocationInfo {
  isRelocated: boolean;
  oldBoxNumber: string | null;
  newBoxNumber: string | null;
  oldBoxOpenedAt: string | null;
  newBoxOpenedAt: string | null;
  relocatedAt: string | null;
  technicianName: string | null;
  reportId: number | null;
}

export function extractBoxRelocationInfo(
  order: AdminOrder,
  report: LockerReportResponse | null,
  logs: RepairLogResponse[],
  view: CustomerOrderView | null,
): BoxRelocationInfo {
  let isRelocated = false;
  let oldBoxNumber: string | null = report?.boxNumber != null ? String(report.boxNumber) : null;
  let newBoxNumber: string | null = null;
  let oldBoxOpenedAt: string | null = null;
  let newBoxOpenedAt: string | null = null;
  let relocatedAt: string | null = null;

  for (const l of logs) {
    const note = l.note ?? "";
    const upper = note.toUpperCase();
    if (upper.includes("ĐIỀU CHUYỂN") || upper.includes("BOX RELOCATED") || upper.includes("RELOCATE")) {
      isRelocated = true;
      if (!relocatedAt && l.createdAt) relocatedAt = l.createdAt;
      const mNew = /(?:sang ô|to box) #?(\d+)/i.exec(note);
      if (mNew) newBoxNumber = mNew[1];
      const mOld = /(?:khóa bảo trì ô|locked box) #?(\d+)/i.exec(note) ?? /box #?(\d+) locked/i.exec(note);
      if (mOld && !oldBoxNumber) oldBoxNumber = mOld[1];
    } else if (upper.includes("MỞ KHẨN CẤP Ô MỚI") || upper.includes("EMERGENCY OPEN NEW BOX")) {
      if (!newBoxOpenedAt && l.createdAt) newBoxOpenedAt = l.createdAt;
      if (!newBoxNumber) {
        const m = /(?:ô|box) #?(\d+)/i.exec(note);
        if (m) newBoxNumber = m[1];
      }
    } else if (upper.includes("MỞ KHẨN CẤP") || upper.includes("EMERGENCY OPEN") || upper.includes("HIỆN TRƯỜNG") || upper.includes("KIỂM TRA")) {
      if (!oldBoxOpenedAt && l.createdAt) oldBoxOpenedAt = l.createdAt;
      if (!oldBoxNumber) {
        const m = /(?:ô|box) #?(\d+)/i.exec(note);
        if (m) oldBoxNumber = m[1];
      }
    }
  }

  for (const entry of order.timeline ?? []) {
    const note = entry.note ?? "";
    if (/điều chuyển hàng sang ô|moved the parcel to box/i.test(note)) {
      isRelocated = true;
      if (!relocatedAt && entry.createdAt) relocatedAt = entry.createdAt;
      if (!newBoxNumber) {
        const m = /(?:sang ô|to box) #?(\d+)/i.exec(note);
        if (m) newBoxNumber = m[1];
      }
    }
  }

  for (const m of view?.milestones ?? []) {
    if (m.code === "BOX_RELOCATED") {
      isRelocated = true;
      if (!relocatedAt && m.occurredAt) relocatedAt = m.occurredAt;
      if (!newBoxNumber) {
        const match = /(?:sang ô|to box) #?(\d+)/i.exec(m.label ?? "");
        if (match) newBoxNumber = match[1];
      }
    }
  }

  if (!newBoxNumber) {
    const fallbackBox = order.sendBoxNumber ?? order.receiveBoxNumber ?? order.reservedBoxNumber;
    if (fallbackBox != null) newBoxNumber = String(fallbackBox);
  }

  const technicianName =
    report?.assignedToTechnicianName ??
    (report?.assignedToUserId != null ? `#${report.assignedToUserId}` : null);

  return {
    isRelocated,
    oldBoxNumber,
    newBoxNumber,
    oldBoxOpenedAt,
    newBoxOpenedAt,
    relocatedAt,
    technicianName,
    reportId: report?.id ?? null,
  };
}

/** Hồ sơ xử lý sự cố ô & điều chuyển sang ô mới (đồng bộ với app khách hàng & nhật ký KTV). */
export function BoxRelocationCard({ info }: { info: BoxRelocationInfo }) {
  const { t } = useTranslation();
  if (!info.isRelocated && !info.oldBoxOpenedAt && !info.newBoxOpenedAt) return null;

  return (
    <Card className="border-emerald-200 dark:border-emerald-900/60" data-tour="order-detail-relocation">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm text-emerald-800 dark:text-emerald-300">
            <ArrowRightLeft className="h-4 w-4" />
            {t("admin.orders.detail.relocation.title")}
          </CardTitle>
          {info.reportId != null && (
            <Link
              to={`/admin/kiosk-maintenance?reportId=${info.reportId}`}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              {t("admin.orders.detail.relocation.viewTicket", { code: `RPT-${info.reportId}` })}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.relocation.subtitle")}</p>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {(info.oldBoxNumber || info.newBoxNumber) && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
            <div className="min-w-[120px]">
              <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.relocation.oldBox")}</p>
              <p className="text-base font-bold text-rose-700 dark:text-rose-400">
                {info.oldBoxNumber ? t("admin.orders.boxNumber", { number: info.oldBoxNumber }) : "—"}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="min-w-[120px]">
              <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.relocation.newBox")}</p>
              <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                {info.newBoxNumber ? t("admin.orders.boxNumber", { number: info.newBoxNumber }) : "—"}
              </p>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {info.oldBoxOpenedAt && (
            <LabelValue label={t("admin.orders.detail.relocation.oldBoxOpenedAt")}>
              {formatDateTime(info.oldBoxOpenedAt)}
            </LabelValue>
          )}
          {info.newBoxOpenedAt && (
            <LabelValue label={t("admin.orders.detail.relocation.newBoxOpenedAt")}>
              {formatDateTime(info.newBoxOpenedAt)}
            </LabelValue>
          )}
          {info.relocatedAt && (
            <LabelValue label={t("admin.orders.detail.relocation.relocatedAt")}>
              {formatDateTime(info.relocatedAt)}
            </LabelValue>
          )}
          {info.technicianName && (
            <LabelValue label={t("admin.orders.detail.relocation.technician")}>
              {info.technicianName}
            </LabelValue>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

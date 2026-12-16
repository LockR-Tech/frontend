import { useMemo, useState } from "react";
import { DeletedTag } from "~/components/shared/DeletedTag";
import { missionStatusLabel } from "../drones/mission-status";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  AlertCircle,
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Link2,
  MapPin,
  Drone as DroneIcon,
  Receipt,
  Store,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import { Skeleton } from "~/components/ui/skeleton";
import {
  useGetDroneIncidentsQuery,
  type DroneParcelIncident,
} from "~/stores/apis/admin/droneIncidents";
import { useGetDroneOrderQuery, type DroneOrderTracking } from "~/stores/apis/admin/droneOrders";
import {
  useGetAllAdminReportsQuery,
  useGetReportLogsQuery,
} from "~/stores/apis/admin/lockerOps";
import { useResolveBoxIncidentMutation } from "~/stores/apis/admin/orders";
import {
  LabelValue,
  MetaBadge,
  ReportErrorState,
  deliveryStageMeta,
  orderPaymentStatusMeta,
  orderStatusMeta,
  orderTypeMeta,
} from "~/components/shared/reporting";
import { formatDateTime } from "~/lib/datetime";
import { formatCurrency, formatNumber } from "~/lib/report-format";
import { useOrderDetail } from "./hooks/useOrderDetail";
import { OrderTimeline } from "./components/OrderTimeline";
import { OrderStatusUpdateModal } from "./components/OrderStatusUpdateModal";
import {
  DroneCurrentPosition,
  DroneFeesCard,
  DroneJourneyLink,
  DroneOpsDetailsCard,
  DroneParcelCard,
  DronePickupCard,
} from "./components/DroneOrderSections";
import {
  BoxRelocationCard,
  extractBoxRelocationInfo,
  FeedbackComplaintsCard,
  IncidentPolicyCard,
  OrderInfoCard,
  ParcelNotesCard,
  PaymentFullCard,
  PickupCodeCard,
  type BoxRelocationInfo,
} from "./components/OrderDetailSections";
import { useOrderExtras } from "./hooks/useOrderExtras";
import { StorageHandoverRecord } from "../storage/components/StorageHandoverRecord";
import { StorageStageBadge } from "../storage/components/StorageStageBadge";
import { adminOrderNextStatuses } from "~/types/admin/reporting";
import type { AdminOrder, AdminOrderFees, CustomerOrderView } from "~/types/admin/reporting";
import { CANCEL_REASON_LABELS } from "../drone-orders/format";
import { formatOrderNextAction } from "./lib/order-next-action";

function getIncidentShortStatus(incident: DroneParcelIncident, t: TFunction): string {
  // Trạng thái sự cố trước, trạng thái thu hồi sau — khớp trang Đơn drone (drone-orders/index.tsx).
  if (incident.status === "CLOSED") return t("admin.droneIncidents.status.closed");
  if (incident.status === "RESOLVED") return t("admin.droneIncidents.status.resolved");
  if (incident.status === "DISPUTED") return t("admin.orders.detail.extra.incidentStatus.disputed");
  if (incident.status === "RESOLUTION_PROPOSED" || incident.status === "AWAITING_CUSTOMER_RESPONSE")
    return t("admin.orders.detail.extra.incidentStatus.awaitingCustomer");
  if (incident.status === "RESOLUTION_IN_PROGRESS")
    return incident.compensationStatus === "PROCESSING"
      ? t("admin.orders.detail.extra.incidentStatus.compensating")
      : t("admin.orders.detail.extra.incidentStatus.executingPlan");
  if (incident.status === "MANUAL_INTERVENTION_REQUIRED") return t("admin.droneIncidents.status.manualInterventionRequired");
  if (incident.recoveryStatus === "SUBMITTED") return t("admin.orders.detail.extra.incidentStatus.recoveryPendingReview");
  if (incident.recoveryStatus === "VERIFIED" || incident.parcelStatus === "RETURNED_TO_HUB")
    return t("admin.orders.detail.extra.incidentStatus.recovered");
  if (incident.recoveryStatus === "SEARCHING") return t("admin.orders.detail.extra.incidentStatus.searching");
  if (incident.recoveryStatus === "ACCEPTED") return t("admin.orders.detail.extra.incidentStatus.techAccepted");
  if (incident.recoveryStatus === "ASSIGNED" || incident.recoveryStatus === "OFFERED")
    return t("admin.orders.detail.extra.incidentStatus.awaitingTech");
  if (incident.recoveryStatus === "AWAITING_ASSIGNMENT" || incident.status === "REPORTED" || incident.recoveryStatus === "OPEN")
    return t("admin.orders.detail.extra.incidentStatus.awaitingDispatch");
  return incident.status;
}

/**
 * Nhãn tủ cho người đọc: ưu tiên TÊN, mã tủ chỉ là phần phụ trong ngoặc.
 * Không bao giờ rơi về `#id` — mã số nội bộ không cho người xem biết tủ nào.
 * Tra cứu hỏng (không có cả tên lẫn mã) thì nói thẳng là chưa tra được.
 */
function lockerLabel(locker: AdminOrder["locker"], t: TFunction): string | null {
  if (!locker) return null;
  if (locker.name && locker.code) return `${locker.name} (${locker.code})`;
  return locker.name ?? locker.code ?? t("admin.orders.lookup.lockerName");
}

/**
 * Thứ tự dòng phí giống lúc tính tiền: giá gốc trước giảm (cùng ghi chú khoản con đã nằm trong tổng),
 * giảm giá voucher, điểm thưởng, tổng phải trả và đối chiếu đã thu / còn phải thu.
 */
function feeRows(fees: AdminOrderFees) {
  return [
    { labelKey: "admin.orders.detail.fees.originalPrice", value: fees.originalPrice },
    { labelKey: "admin.orders.detail.fees.reservationFee", value: fees.reservationFee },
    { labelKey: "admin.orders.detail.fees.storagePrice", value: fees.storagePrice },
    { labelKey: "admin.orders.detail.fees.shippingFee", value: fees.shippingFee },
    { labelKey: "admin.orders.detail.fees.discount", value: fees.discount, negative: true },
  ].filter((row) => Number(row.value ?? 0) > 0);
}

/** Dòng "Điểm thưởng": chỉ hiện khi đơn có dùng điểm (trừ sau voucher). */
function PointsDiscountRow({ order, t }: { order: AdminOrder; t: TFunction }) {
  const pointsUsed = Number(order.pointsUsed ?? 0);
  if (!(pointsUsed > 0)) return null;
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{t("admin.orders.detail.fees.pointsDiscount")}</span>
      <span className="text-right text-emerald-600 dark:text-emerald-400">
        − {formatCurrency(order.pointsDiscount ?? 0)}{" "}
        <span className="text-xs text-muted-foreground">
          ({t("admin.orders.detail.fees.pointsUsed", { points: formatNumber(pointsUsed) })})
          {order.pointsRefundedAt
            ? ` · ${t("admin.orders.detail.fees.pointsRefundedAt", { time: formatDateTime(order.pointsRefundedAt) })}`
            : ""}
        </span>
      </span>
    </div>
  );
}

/**
 * Backend trả `appliedPromotionCodes` là MỘT chuỗi nối bằng dấu phẩy, không phải mảng.
 * Đơn cũ chỉ có `promotionCode` thì dùng mã đó.
 */
function parsePromotionCodes(order: AdminOrder): string[] {
  const raw = order.appliedPromotionCodes;
  const codes =
    typeof raw === "string"
      ? raw.split(",").map((code) => code.trim()).filter(Boolean)
      : [];
  if (codes.length > 0) return codes;
  return order.promotionCode ? [order.promotionCode] : [];
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-20 w-full" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}

function CustomerCard({ order, view }: { order: AdminOrder; view: CustomerOrderView | null }) {
  const { t } = useTranslation();
  const { customer, receiver } = order;
  const isRental = order.type === "RENTAL";
  const receiverAccountId = receiver?.userId ?? order.receiverUserId ?? order.receiverId;
  const isSelfRecipient = order.userId != null && receiverAccountId != null && order.userId === receiverAccountId;
  const delegateAt = view?.delegatedAt ?? order.delegate?.delegatedAt ?? null;
  const delegateName = view?.delegateName ?? order.delegate?.name ?? null;
  const delegatePhone = view?.delegatePhone ?? order.delegate?.phone ?? null;
  const delegateNote = view?.delegateNote ?? order.delegate?.note ?? null;
  const isDelegated = Boolean(delegateAt);
  const receiverName = receiver?.name ?? view?.receiverName ?? order.receiverName;
  const receiverPhone = receiver?.phone ?? view?.receiverPhone ?? order.receiverPhone;
  const receiverEmail = receiver?.email ?? view?.receiverEmail;
  const custodyText = isRental
    ? null
    : isDelegated
      ? t("admin.orders.detail.customer.custodyDelegated")
      : isSelfRecipient
        ? t("admin.orders.detail.customer.custodySelf")
        : t("admin.orders.detail.customer.custodyHandedOver");

  return (
    <Card data-tour="order-detail-customer">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Users className="h-4 w-4" />
          {t("common.customer")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <User className="h-3 w-3" />
              {isRental ? t("admin.orders.fields.renter") : t("admin.orders.fields.sender")}
            </p>
            {customer?.id && (
              <Link
                to={`/admin/users/${customer.id}`}
                className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
              >
                {t("admin.orders.detail.customer.viewProfile")}
                <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>
          <LabelValue label={t("admin.orders.fields.fullName")}>
            {customer?.fullName ? (
              <span className="inline-flex items-center gap-1.5">
                {customer.fullName}
                {customer.status === "DELETED" && <DeletedTag />}
              </span>
            ) : null}
          </LabelValue>
          <LabelValue label={t("common.phoneShort")} mono>
            {customer?.phoneNumber}
          </LabelValue>
          <LabelValue label={t("common.email")}>{customer?.email}</LabelValue>
          <LabelValue label={t("admin.orders.fields.accountStatus")}>
            {customer?.status ? t(`shared.accountStatus.${customer.status}`, { defaultValue: customer.status }) : null}
          </LabelValue>
        </div>

        {/* Thuê ô không có người nhận: người thuê tự bỏ và lấy đồ. */}
        {!isRental && (
        <>
        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <User className="h-3 w-3" />
              {t("admin.orders.fields.receiver")}
            </p>
            {receiver?.userId && (
              <Link
                to={`/admin/users/${receiver.userId}`}
                className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
              >
                {t("admin.orders.detail.customer.viewProfile")}
                <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>
          {custodyText && (
            <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground leading-relaxed">
              {custodyText}
            </p>
          )}
          <LabelValue label={t("admin.orders.detail.customer.receiverName")}>{receiverName}</LabelValue>
          {receiverPhone && (
            <LabelValue label={t("admin.orders.detail.customer.receiverPhone")} mono>
              {receiverPhone}
            </LabelValue>
          )}
          {receiverEmail && (
            <LabelValue label={t("admin.orders.detail.customer.receiverEmail")}>{receiverEmail}</LabelValue>
          )}
          {/* Thông tin tài khoản chỉ có khi người nhận đã có tài khoản Lock.R. */}
          {receiver?.userId ? (
            <>
              <LabelValue label={t("admin.orders.detail.customer.receiverAccount")}>
                <span>
                  {receiver.accountFullName ??
                    t("admin.orders.detail.customer.receiverAccountNoName")}
                  {receiver.accountPhoneNumber
                    ? ` · ${receiver.accountPhoneNumber}`
                    : ""}
                </span>
              </LabelValue>
              {receiver.accountEmail && (
                <LabelValue label={t("admin.orders.detail.customer.accountEmail")}>{receiver.accountEmail}</LabelValue>
              )}
            </>
          ) : (
            <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.customer.noLockrAccount")}</p>
          )}
          {isDelegated && (
            <div className="space-y-1.5 rounded-md border bg-muted/30 p-2.5 mt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t("admin.orders.detail.customer.delegateSection")}
              </p>
              <LabelValue label={t("admin.orders.detail.customer.delegateNamePhone")}>
                {[delegateName, delegatePhone].filter(Boolean).join(" · ") || null}
              </LabelValue>
              {delegateAt && (
                <LabelValue label={t("admin.orders.detail.view.delegatedAt")} mono>
                  {formatDateTime(delegateAt)}
                </LabelValue>
              )}
              {delegateNote && (
                <LabelValue label={t("admin.orders.detail.view.delegateNote")}>{delegateNote}</LabelValue>
              )}
            </div>
          )}
        </div>
        </>
        )}
      </CardContent>
    </Card>
  );
}

/** Đơn drone chỉ giao VÀO tủ: không có ô gửi, ô khách chọn là ô nhận. Đơn cũ (trước V32) còn lưu ô ở sendBox. */
function isDroneOrder(order: AdminOrder) {
  return order.type === "DRONE_DELIVERY";
}

function droneReceiveBoxNumber(order: AdminOrder) {
  return order.receiveBoxNumber ?? order.reservedBoxNumber ?? order.sendBoxNumber;
}

/** Ô của đơn gửi hàng / thuê ô (backend đổi cả ba trường khi chuyển ô, nên lấy trường đầu tiên có giá trị). */
function orderBoxNumber(order: AdminOrder) {
  return order.sendBoxNumber ?? order.receiveBoxNumber ?? order.reservedBoxNumber;
}

function DroneLockerCard({
  order,
  droneOrder,
}: {
  order: AdminOrder;
  droneOrder?: DroneOrderTracking | null;
}) {
  const { t } = useTranslation();
  const sourceLocker =
    order.sourceLocker ?? order.drone?.sourceLocker ?? null;
  const sourceLockerFallback = droneOrder?.sourceLocker ?? null;
  const sourceBoxNumber = order.sourceBoxNumber ?? droneOrder?.sourceBoxNumber ?? null;
  const receiveLocker = order.destinationLocker ?? order.locker;
  const boxNumber = droneReceiveBoxNumber(order);
  return (
    <Card data-tour="order-detail-drone-locker">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4" />
          {t("admin.orders.detail.locker.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {(sourceLocker || sourceLockerFallback) && (
          <>
            <div className="flex items-center justify-between gap-2">
              <LabelValue label={t("admin.orders.detail.locker.sourceLocker")}>
                {lockerLabel(sourceLocker, t) ??
                  (sourceLockerFallback?.name && sourceLockerFallback?.code
                    ? `${sourceLockerFallback.name} (${sourceLockerFallback.code})`
                    : sourceLockerFallback?.name ?? sourceLockerFallback?.code)}
              </LabelValue>
              {(sourceLocker?.id ?? sourceLockerFallback?.lockerId) && (
                <Link
                  to={`/admin/lockers/${sourceLocker?.id ?? sourceLockerFallback?.lockerId}`}
                  className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  {t("admin.orders.detail.locker.viewLocker")}
                  <ExternalLink className="h-3 w-3" />
                </Link>
              )}
            </div>
            {(sourceLocker?.address ?? sourceLockerFallback?.address) && (
              <LabelValue label={t("admin.orders.detail.locker.sourceLockerAddress")}>
                {sourceLocker?.address ?? sourceLockerFallback?.address}
              </LabelValue>
            )}
            {sourceBoxNumber != null ? (
              <LabelValue label={t("admin.orders.detail.locker.sourceBox")}>
                {t("admin.orders.boxNumber", { number: sourceBoxNumber })}
              </LabelValue>
            ) : droneOrder?.pickup ? (
              <p className="text-[11px] text-muted-foreground">
                {t("admin.orders.detail.locker.sourceHomePickup")}
              </p>
            ) : null}
            <Separator />
          </>
        )}
        <div className="flex items-center justify-between gap-2">
          <LabelValue label={t("admin.orders.detail.locker.receiveLocker")}>
            {lockerLabel(receiveLocker, t)}
          </LabelValue>
          {receiveLocker?.id && (
            <Link
              to={`/admin/lockers/${receiveLocker.id}`}
              className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              {t("admin.orders.detail.locker.viewLocker")}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
        <LabelValue label={t("admin.orders.detail.locker.receiveLockerAddress")}>
          {receiveLocker?.address}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.locker.receiveBox")}>
          {boxNumber !== null ? t("admin.orders.boxNumber", { number: boxNumber }) : null}
        </LabelValue>
        <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.locker.droneNoSendBox")}</p>
      </CardContent>
    </Card>
  );
}

function LockerCard({
  order,
  droneOrder,
  relocationInfo,
}: {
  order: AdminOrder;
  droneOrder?: DroneOrderTracking | null;
  relocationInfo?: BoxRelocationInfo | null;
}) {
  const { t } = useTranslation();
  const { locker, destinationLocker, store } = order;
  if (isDroneOrder(order)) return <DroneLockerCard order={order} droneOrder={droneOrder} />;
  const sendBox = order.sendBoxNumber;
  const receiveBox = order.receiveBoxNumber;
  const reservedBox = order.reservedBoxNumber;
  const hasDistinctReceiveBox =
    sendBox != null && receiveBox != null && sendBox !== receiveBox;
  const singleBox = orderBoxNumber(order);
  return (
    <Card data-tour="order-detail-locker">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4" />
          {t("admin.orders.detail.locker.title")}
          {locker?.id && (
            <Link
              to={`/admin/lockers/${locker.id}`}
              className="ml-auto text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
            >
              {t("admin.orders.detail.locker.viewLocker")}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <LabelValue label={destinationLocker ? t("admin.orders.detail.locker.sendLocker") : t("admin.orders.detail.locker.locker")}>
          {lockerLabel(locker, t)}
        </LabelValue>
        <LabelValue label={destinationLocker ? t("admin.orders.detail.locker.sendLockerAddress") : t("admin.orders.detail.locker.lockerAddress")}>
          {locker?.address}
        </LabelValue>
        {locker?.status && (
          <LabelValue label={t("admin.orders.detail.locker.lockerStatus")}>
            {t(`admin.lockers.status.${locker.status}`, { defaultValue: locker.status })}
          </LabelValue>
        )}

        {destinationLocker && (
          <>
            <LabelValue label={t("admin.orders.detail.locker.destinationLocker")}>
              {destinationLocker.id ? (
                <Link to={`/admin/lockers/${destinationLocker.id}`} className="text-primary hover:underline">
                  {lockerLabel(destinationLocker, t)}
                </Link>
              ) : (
                lockerLabel(destinationLocker, t)
              )}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.locker.destinationLockerAddress")}>
              {destinationLocker.address}
            </LabelValue>
          </>
        )}

        {order.status !== "EXPIRED" && (
          hasDistinctReceiveBox ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <LabelValue label={t("admin.orders.detail.locker.sendBox")}>
                  {t("admin.orders.boxNumber", { number: sendBox })}
                </LabelValue>
                <LabelValue label={t("admin.orders.detail.locker.receiveBox")}>
                  {t("admin.orders.boxNumber", { number: receiveBox })}
                </LabelValue>
              </div>
              <p className="text-[11px] text-muted-foreground">{t("admin.orders.detail.locker.boxRelocated")}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <LabelValue
                label={
                  order.type === "RENTAL"
                    ? t("admin.orders.detail.locker.rentalBox")
                    : t("admin.orders.detail.locker.sendBoxSingle")
                }
              >
                {singleBox !== null ? t("admin.orders.boxNumber", { number: singleBox }) : null}
              </LabelValue>
              {relocationInfo?.isRelocated &&
                relocationInfo.oldBoxNumber &&
                relocationInfo.newBoxNumber &&
                relocationInfo.oldBoxNumber !== relocationInfo.newBoxNumber && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    {t("admin.orders.detail.locker.boxRelocatedFromTo", {
                      oldBox: relocationInfo.oldBoxNumber,
                      newBox: relocationInfo.newBoxNumber,
                    })}
                  </p>
                )}
            </div>
          )
        )}
        {reservedBox != null && reservedBox !== sendBox && reservedBox !== receiveBox && order.status !== "EXPIRED" && (
          <LabelValue label={t("admin.orders.detail.locker.reservedBox")}>
            {t("admin.orders.boxNumber", { number: reservedBox })}
          </LabelValue>
        )}
        {order.rentalCellType && (
          <LabelValue label={t("admin.orders.detail.locker.cellType")}>{order.rentalCellType}</LabelValue>
        )}
        {order.status === "EXPIRED" && (
          <div className="space-y-1">
            <StorageStageBadge order={order} />
            <p className="text-[11px] text-muted-foreground">
              {order.storage?.stage === "AWAITING_RETRIEVAL"
                ? t("admin.storage.detail.awaitingRetrieval")
                : t("admin.orders.detail.locker.expiredNoBox")}
            </p>
            {order.storage?.storedAt && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                {order.storage.movedByUserId != null
                  ? t("admin.storage.detail.storedByStaff", {
                      time: formatDateTime(order.storage.storedAt),
                      name: order.storage.movedByName || `#${order.storage.movedByUserId}`,
                    })
                  : t("admin.storage.detail.storedBySystem", {
                      time: formatDateTime(order.storage.storedAt),
                    })}
              </p>
            )}
            <Link to="/admin/storage" className="text-[11px] text-primary hover:underline">
              {t("admin.storage.detail.openList")}
            </Link>
          </div>
        )}
        <StorageHandoverRecord order={order} />

        <Separator />

        <div className="flex items-center justify-between gap-2">
          <LabelValue label={t("common.store")}>
            <span className="inline-flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-muted-foreground" />
              {store?.name ?? null}
            </span>
          </LabelValue>
          {store?.id && (
            <Link
              to={`/admin/stores/${store.id}`}
              className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              {t("admin.orders.detail.locker.viewStore")}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
        <LabelValue label={t("admin.orders.detail.locker.storeContact")} mono>
          {store?.contactPhone}
        </LabelValue>
        {/* PIN và QR nằm ở khối "Mã lấy hàng". */}
      </CardContent>
    </Card>
  );
}

function DroneCard({
  order,
  parcelDropIncident,
  droneOrder,
}: {
  order: AdminOrder;
  parcelDropIncident?: DroneParcelIncident | null;
  droneOrder?: DroneOrderTracking | null;
}) {
  const { t } = useTranslation();
  const drone = order.drone;
  if (!drone) return null;

  return (
    <Card data-tour="order-detail-drone">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <DroneIcon className="h-4 w-4" />
          {t("admin.orders.detail.drone.title")}
          <span className="ml-auto font-normal">
            <DroneJourneyLink orderId={order.id} />
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {drone.deliveryStage && (
            <MetaBadge meta={deliveryStageMeta(drone.deliveryStage)} />
          )}
          {drone.missionStatus && (
            <span className="text-xs text-muted-foreground self-center">
              {t("admin.orders.detail.drone.mission", { status: missionStatusLabel(t, drone.missionStatus) })}
            </span>
          )}
        </div>

        {parcelDropIncident && (
          <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-xs text-red-900">
            <div className="flex items-center gap-1.5 font-medium truncate">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
              <span>
                {t("admin.orders.detail.extra.dropIncidentWithCode", {
                  code: parcelDropIncident.incidentCode,
                  status: getIncidentShortStatus(parcelDropIncident, t),
                })}
              </span>
            </div>
            <Link
              to={`/admin/drone-incidents/${parcelDropIncident.id}`}
              className="font-semibold text-red-700 hover:underline inline-flex items-center gap-1 shrink-0 ml-2"
            >
              {t("button.detail")} <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        )}

        {/* Khi đơn chưa được gán nhiệm vụ, backend chỉ trả chặng và tủ đích. */}
        {drone.missionId === null ? (
          <p className="text-xs text-muted-foreground">
            {t("admin.orders.detail.drone.noMission")}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <LabelValue label="Drone">
              {/* Mã drone là tên gọi ngoài đời của thiết bị (DR-01), luôn ưu tiên. */}
              {drone.droneCode ?? t("admin.orders.lookup.droneCode")}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.drone.dispatcher")}>
              {drone.assignedByUserId
                ? t("admin.orders.detail.drone.assignedManually")
                : t("admin.orders.detail.drone.assignedAuto")}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.drone.sourceLocker")}>
              {lockerLabel(drone.sourceLocker, t) ?? t("admin.orders.lookup.lockerName")}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.locker.destinationLocker")}>
              {/* Tủ đích của đơn và của chuyến bay là một; khối Tủ ở trên đã có tên. */}
              {lockerLabel(order.destinationLocker, t) ?? t("admin.orders.lookup.lockerName")}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.drone.readyToLaunch")}>
              {drone.readyToLaunchAt ? formatDateTime(drone.readyToLaunchAt) : null}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.drone.launching")}>
              {drone.launchingAt ? formatDateTime(drone.launchingAt) : null}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.drone.missionCreated")}>
              {drone.createdAt ? formatDateTime(drone.createdAt) : null}
            </LabelValue>
            <LabelValue label={t("admin.orders.detail.updatedAt")}>
              {drone.updatedAt ? formatDateTime(drone.updatedAt) : null}
            </LabelValue>
            {droneOrder?.batteryPercentAtLaunch != null && (
              <LabelValue label={t("admin.orders.detail.drone.batteryAtLaunch")}>
                {`${formatNumber(droneOrder.batteryPercentAtLaunch)}%`}
              </LabelValue>
            )}
            {droneOrder?.etaMinutes != null && (
              <LabelValue label={t("admin.orders.detail.drone.etaMinutes")}>
                {t("admin.orders.detail.drone.etaMinutesValue", {
                  minutes: formatNumber(droneOrder.etaMinutes),
                })}
              </LabelValue>
            )}
            {droneOrder?.loadedByName && (
              <LabelValue label={t("admin.orders.detail.drone.loadedBy")}>
                {droneOrder.loadedByName}
              </LabelValue>
            )}
            {droneOrder?.loadedAt && (
              <LabelValue label={t("admin.orders.detail.drone.loadedAt")} mono>
                {formatDateTime(droneOrder.loadedAt)}
              </LabelValue>
            )}
            {droneOrder &&
              (droneOrder.parcelMatched != null ||
                droneOrder.payloadSecured != null ||
                droneOrder.compartmentLocked != null) && (
                <LabelValue label={t("admin.orders.detail.drone.safetyChecks")} className="col-span-2">
                  {[
                    droneOrder.parcelMatched ? t("admin.orders.detail.drone.parcelMatched") : null,
                    droneOrder.payloadSecured ? t("admin.orders.detail.drone.payloadSecured") : null,
                    droneOrder.compartmentLocked ? t("admin.orders.detail.drone.compartmentLocked") : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || null}
                </LabelValue>
              )}
            {droneOrder?.landedAt && (
              <LabelValue label={t("admin.orders.detail.drone.landedAt")} mono>
                {formatDateTime(droneOrder.landedAt)}
              </LabelValue>
            )}
            {droneOrder?.depositedAt && (
              <LabelValue label={t("admin.orders.detail.drone.depositedAt")} mono>
                {formatDateTime(droneOrder.depositedAt)}
              </LabelValue>
            )}
            {droneOrder?.depositedByName && (
              <LabelValue label={t("admin.orders.detail.drone.depositedBy")}>
                {droneOrder.depositedByName}
              </LabelValue>
            )}
            {droneOrder?.missionEndedAt && (
              <LabelValue label={t("admin.orders.detail.drone.missionEndedAt")} mono>
                {formatDateTime(droneOrder.missionEndedAt)}
              </LabelValue>
            )}
            {droneOrder && <DroneCurrentPosition drone={droneOrder} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { order, isLoading, error, refetch, isValidId } = useOrderDetail(orderId);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [resolveBoxIncident, { isLoading: resolvingBoxIncident }] = useResolveBoxIncidentMutation();

  const { data: droneIncidentsData } = useGetDroneIncidentsQuery(undefined, {
    pollingInterval: 15000,
  });
  const incidents = droneIncidentsData?.data ?? [];

  // Đơn drone: phần riêng (lấy hàng, kiện, phí, mã thanh toán) đọc cùng nguồn với app khách.
  const droneQuery = useGetDroneOrderQuery(order?.id ?? 0, {
    skip: !order || !isDroneOrder(order),
    pollingInterval: 15000,
  });
  const droneOrder = order && isDroneOrder(order) ? droneQuery.data?.data ?? null : null;
  // Đơn như app khách thấy + giao dịch/hoàn tiền của đơn (khối thông tin, mã lấy hàng, thanh toán, kiện).
  const extras = useOrderExtras(order?.id);
  const parcelDropIncident = useMemo(() => {
    if (!order) return null;
    return (
      incidents.find(
        (inc) =>
          inc.orderId === order.id ||
          (order.orderCode && inc.orderCode === order.orderCode),
      ) ?? null
    );
  }, [incidents, order]);

  const hasBoxIncidentOrRelocation = useMemo(() => {
    if (!order || isDroneOrder(order)) return false;
    if (order.boxIncidentOpenedAt || extras.view?.boxIncidentOpenedAt) return true;
    if (
      order.timeline?.some((e) =>
        /điều chuyển hàng sang ô|moved the parcel to box|sự cố ô/i.test(e.note ?? ""),
      )
    ) {
      return true;
    }
    return Boolean(
      extras.view?.milestones?.some(
        (m) => m.code === "BOX_RELOCATED" || m.code === "BOX_INCIDENT_OPENED",
      ),
    );
  }, [order, extras.view]);

  const { data: adminReportsData } = useGetAllAdminReportsQuery(undefined, {
    skip: !hasBoxIncidentOrRelocation,
  });

  const linkedBoxReport = useMemo(() => {
    if (!order || !adminReportsData?.data) return null;
    const matches = adminReportsData.data.filter(
      (r) =>
        r.orderId === order.id ||
        (order.orderCode && r.orderCode === order.orderCode),
    );
    if (matches.length === 0) return null;
    return [...matches].sort((a, b) => b.id - a.id)[0];
  }, [adminReportsData, order]);

  const { data: linkedReportLogsData } = useGetReportLogsQuery(
    linkedBoxReport?.id ?? 0,
    { skip: !linkedBoxReport?.id },
  );

  const relocationInfo = useMemo(() => {
    if (!order) return null;
    return extractBoxRelocationInfo(
      order,
      linkedBoxReport,
      linkedReportLogsData?.data ?? [],
      extras.view,
    );
  }, [order, linkedBoxReport, linkedReportLogsData, extras.view]);

  if (isLoading) return <DetailSkeleton />;

  if (!isValidId || (error && !order)) {
    return (
      <div className="space-y-4">
        {error ? (
          <ReportErrorState
            error={error}
            onRetry={refetch}
            title={t("admin.orders.detail.loadFailed")}
          />
        ) : (
          <div className="text-center py-12">
            <AlertCircle className="mx-auto h-12 w-12 text-muted-foreground/70" />
            <h3 className="mt-4 text-lg font-medium">
              {t("admin.orders.detail.invalidId")}
            </h3>
          </div>
        )}
        <div className="text-center">
          <Button onClick={() => navigate("/admin/orders")} variant="outline">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t("admin.orders.detail.backToList")}
          </Button>
        </div>
      </div>
    );
  }

  if (!order) return null;

  const fees = order.fees;
  const promotionCodes = parsePromotionCodes(order);
  const view = extras.view;
  const pendingExtHours = view?.pendingExtensionHours ?? order.pendingExtensionHours ?? 0;
  const pendingExtFee = view?.pendingExtensionFee ?? order.pendingExtensionFee ?? 0;
  const boxIncidentAt = view?.boxIncidentOpenedAt ?? order.boxIncidentOpenedAt;
  const boxIncidentBlocked = Boolean(order.boxIncidentBlocksAccess);
  const nextStepText = formatOrderNextAction(order, view, t);
  const cancelReasonText =
    order.cancelReason !== null && order.cancelReason !== undefined
      ? CANCEL_REASON_LABELS[order.cancelReason]
        ? t(CANCEL_REASON_LABELS[order.cancelReason])
        : t("admin.orders.detail.parcel.cancelReasonCode", { code: order.cancelReason })
      : null;
  const paidAmount = view?.paidAmount ?? order.payment?.paidAmount ?? null;
  const amountDue = view?.amountDue ?? order.payment?.outstandingAmount ?? null;
  const liveOvertime = Number(view?.pickupOvertimeFee ?? 0);

  const handleResolveBoxIncident = async () => {
    const code = order.orderCode ?? `#${order.id}`;
    if (!confirm(t("admin.orders.detail.resolveBoxIncidentConfirm", { code }))) return;
    try {
      await resolveBoxIncident(order.id).unwrap();
      toast.success(t("admin.orders.detail.resolveBoxIncidentSuccess", { code }));
      refetch();
    } catch (err) {
      const message = (err as { data?: { message?: string } })?.data?.message;
      toast.error(t("admin.orders.detail.resolveBoxIncidentFailed"), {
        description: message,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-5">
        <div className="flex items-center gap-3 min-w-0" data-tour="order-detail-header">
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground truncate">
              {order.orderCode ?? t("admin.orders.noCode")}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              {t("admin.orders.detail.idCreated", {
                id: order.id,
                time: formatDateTime(order.createdAt),
              })}
            </p>
          </div>
        </div>
        {adminOrderNextStatuses(order.status).length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsStatusModalOpen(true)}
            data-tour="order-detail-update-status"
          >
            <Edit3 className="mr-1.5 h-3.5 w-3.5" />
            {t("admin.orders.updateStatus")}
          </Button>
        )}
      </div>

      {/* Băng trạng thái */}
      <div
        className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center gap-3"
        data-tour="order-detail-status-band"
      >
        <MetaBadge meta={orderStatusMeta(order.status)} />
        <MetaBadge meta={orderTypeMeta(order.type)} hideIcon />
        <MetaBadge meta={orderPaymentStatusMeta(order.paymentStatus)} hideIcon />
        {order.deliveryStage && (
          <MetaBadge meta={deliveryStageMeta(order.deliveryStage)} hideIcon />
        )}
        {parcelDropIncident && (
          <Link
            to={`/admin/drone-incidents/${parcelDropIncident.id}`}
            title={t("admin.orders.detail.extra.dropIncidentTitle", { code: parcelDropIncident.incidentCode })}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 shadow-xs hover:bg-red-100 hover:border-red-400 transition-colors"
          >
            <AlertCircle className="h-3.5 w-3.5 text-red-600 shrink-0" />
            <span>{t("admin.orders.detail.extra.dropIncident", { status: getIncidentShortStatus(parcelDropIncident, t) })}</span>
            <ExternalLink className="h-3 w-3 text-red-500 opacity-70" />
          </Link>
        )}
        {/* Đơn đã kết thúc chỉ báo khi thật sự có phí quá hạn (backend cũ gắn cờ theo giờ hiện tại). */}
        {/* Đơn "Quá hạn" (đồ đã vào kho) đã có nhãn trạng thái riêng nên không lặp lại. */}
        {order.overtime &&
          order.status !== "EXPIRED" &&
          (!["COMPLETED", "CANCELED"].includes(order.status) || Number(order.fees?.overtimeFee ?? order.extraFee ?? 0) > 0) && (
          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
            {["COMPLETED", "CANCELED"].includes(order.status)
              ? t("admin.orders.detail.overtime.charged")
              : order.type === "RENTAL"
                ? t("admin.orders.detail.overtime.rental")
                : t("admin.orders.detail.overtime.pickup")}
          </span>
        )}
        <span className="text-xs text-muted-foreground ml-auto font-mono">
          {t("admin.orders.detail.updatedAtTime", {
            time: formatDateTime(order.updatedAt ?? order.createdAt),
          })}
        </span>
      </div>

      {/* Dải cảnh báo & bước tiếp theo nổi bật để admin nắm ngay tình trạng đơn */}
      {(pendingExtHours > 0 || boxIncidentAt || extras.viewError || order.status === "CANCELED" || nextStepText) && (
        <div className="space-y-2" data-tour="order-detail-alerts">
          {extras.viewError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{t("admin.orders.detail.alerts.viewError")}</span>
            </div>
          )}
          {pendingExtHours > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
              <Clock className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {t("admin.orders.detail.alerts.pendingExtension", {
                  hours: formatNumber(pendingExtHours),
                  fee: formatCurrency(pendingExtFee),
                })}
              </span>
            </div>
          )}
          {boxIncidentAt && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
              <span className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {t(
                    boxIncidentBlocked
                      ? "admin.orders.detail.alerts.boxIncidentBlocked"
                      : "admin.orders.detail.alerts.boxIncidentPending",
                    { time: formatDateTime(boxIncidentAt) },
                  )}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <Link
                  to="/admin/kiosk-maintenance"
                  className="font-medium underline underline-offset-2 hover:opacity-80"
                >
                  {t("admin.orders.detail.crossLinks.maintenance")}
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs bg-background"
                  disabled={resolvingBoxIncident}
                  onClick={handleResolveBoxIncident}
                >
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                  {t("admin.orders.detail.resolveBoxIncident")}
                </Button>
              </div>
            </div>
          )}
          {order.status === "CANCELED" && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {cancelReasonText
                  ? t("admin.orders.detail.alerts.canceled", { reason: cancelReasonText })
                  : t("admin.orders.detail.alerts.canceledNoReason")}
              </span>
            </div>
          )}
          {nextStepText && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground/90">
              <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span>{t("admin.orders.detail.alerts.nextStep", { action: nextStepText })}</span>
            </div>
          )}
        </div>
      )}

      {isDroneOrder(order) && droneQuery.isError && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
          {t("admin.orders.detail.droneInfo.loadFailed")}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:items-start">
        <div className="lg:col-span-2 flex flex-col gap-6">
          {relocationInfo && <BoxRelocationCard info={relocationInfo} />}
          <OrderInfoCard order={order} view={extras.view} drone={droneOrder} />

          {/* Phí */}
          {droneOrder ? (
            <DroneFeesCard drone={droneOrder} />
          ) : (
          <Card data-tour="order-detail-fees">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Receipt className="h-4 w-4" />
                {t("admin.orders.detail.fees.title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {fees ? (
                <>
                  {feeRows(fees).map((row) => (
                    <div key={row.labelKey} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">{t(row.labelKey)}</span>
                      <span className={row.negative ? "text-emerald-600 dark:text-emerald-400" : ""}>
                        {row.negative && (row.value ?? 0) > 0 ? "− " : ""}
                        {formatCurrency(row.value)}
                      </span>
                    </div>
                  ))}
                  {Number(fees.overtimeFee ?? 0) > 0 && (
                    <div className="flex justify-between gap-3 pl-3 text-xs text-muted-foreground">
                      <span>{t("admin.orders.detail.fees.overtimeSettledIncluded")}</span>
                      <span>{formatCurrency(fees.overtimeFee)}</span>
                    </div>
                  )}
                  {pendingExtHours > 0 && Number(pendingExtFee) > 0 && (
                    <div className="flex justify-between gap-3 pl-3 text-xs text-amber-700 dark:text-amber-400">
                      <span>{t("admin.orders.detail.fees.pendingExtensionIncluded", { hours: formatNumber(pendingExtHours) })}</span>
                      <span>{formatCurrency(pendingExtFee)}</span>
                    </div>
                  )}
                  <PointsDiscountRow order={order} t={t} />
                  {liveOvertime > 0 && Number(fees.overtimeFee ?? 0) === 0 && (
                    <div className="flex justify-between gap-3 text-amber-700 dark:text-amber-400">
                      <span>{t("admin.orders.detail.fees.pendingOvertimeEstimate")}</span>
                      <span>{formatCurrency(liveOvertime)}</span>
                    </div>
                  )}
                  <Separator />
                  <div className="flex justify-between gap-3 font-semibold">
                    <span>{t("admin.orders.detail.fees.total")}</span>
                    <span className="text-base">{formatCurrency(fees.totalPrice)}</span>
                  </div>
                  {(paidAmount !== null || amountDue !== null) && (
                    <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                      {paidAmount !== null && (
                        <div className="flex justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5">
                          <span className="text-muted-foreground">{t("admin.orders.detail.fees.paidAmount")}</span>
                          <span className="font-medium">{formatCurrency(paidAmount)}</span>
                        </div>
                      )}
                      {amountDue !== null && (
                        <div className="flex justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5">
                          <span className="text-muted-foreground">{t("admin.orders.detail.fees.amountDue")}</span>
                          <span className={Number(amountDue) > 0 ? "font-semibold text-amber-600 dark:text-amber-400" : "font-medium"}>
                            {formatCurrency(amountDue)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {Number(fees.overtimeFee ?? 0) > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      {t("admin.orders.detail.fees.basePrice", {
                        amount: formatCurrency(fees.basePrice),
                      })}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <PointsDiscountRow order={order} t={t} />
                  <div className="flex justify-between gap-3 font-semibold">
                    <span>{t("admin.orders.detail.fees.total")}</span>
                    <span>{formatCurrency(order.totalPrice)}</span>
                  </div>
                </>
              )}

              {promotionCodes.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("admin.orders.detail.fees.promotions", {
                    codes: promotionCodes.join(", "),
                  })}
                </p>
              )}
            </CardContent>
          </Card>
          )}

          {/* Kiện hàng & ghi chú — như khối "Kiện hàng" trên app khách */}
          {droneOrder ? (
            <>
              <DroneParcelCard order={order} drone={droneOrder} view={extras.view} />
              <DronePickupCard drone={droneOrder} />
              <DroneOpsDetailsCard drone={droneOrder} />
            </>
          ) : (
            <ParcelNotesCard order={order} view={extras.view} />
          )}

          <FeedbackComplaintsCard order={order} />

          {/* Lịch sử trạng thái */}
          <Card data-tour="order-detail-history">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Clock className="h-4 w-4" />
                {t("admin.orders.detail.statusHistory")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <OrderTimeline timeline={order.timeline} />
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <CustomerCard order={order} view={extras.view} />
          <LockerCard order={order} droneOrder={droneOrder} relocationInfo={relocationInfo} />
          <PickupCodeCard order={order} view={extras.view} drone={droneOrder} />
          <PaymentFullCard
            order={order}
            view={extras.view}
            drone={droneOrder}
            payments={extras.payments}
            paymentsError={extras.paymentsError}
            refunds={extras.refunds}
          />
          <DroneCard order={order} parcelDropIncident={parcelDropIncident} droneOrder={droneOrder} />
          <IncidentPolicyCard order={order} />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Link2 className="h-4 w-4" />
                {t("admin.orders.detail.crossLinks.title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2 text-xs">
              {isDroneOrder(order) && (
                <Link
                  to="/admin/drone-logs"
                  className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted"
                >
                  {t("admin.orders.detail.crossLinks.iotLogs")}
                  <ExternalLink className="h-3 w-3" />
                </Link>
              )}
              <Link
                to={isDroneOrder(order) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted"
              >
                {t("admin.orders.detail.crossLinks.maintenance")}
                <ExternalLink className="h-3 w-3" />
              </Link>
              <Link
                to={order.rating ? `/admin/feedback/${order.rating.id}` : "/admin/feedback"}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted"
              >
                {t("admin.orders.detail.crossLinks.feedback")}
                <ExternalLink className="h-3 w-3" />
              </Link>
              <Link
                to="/admin/audit-logs"
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted"
              >
                {t("admin.orders.detail.crossLinks.auditLogs")}
                <ExternalLink className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>

          <Card className="border-dashed">
            <CardContent className="p-4 flex items-start gap-2.5">
              <Box className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">
                <Trans
                  i18nKey="admin.orders.detail.timezoneNote"
                  components={{ mono: <span className="font-mono" /> }}
                />
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {isStatusModalOpen && (
        <OrderStatusUpdateModal
          order={order}
          onClose={() => setIsStatusModalOpen(false)}
          onUpdated={refetch}
        />
      )}
    </div>
  );
}

import { useState } from "react";
import { useMapPointDialog } from "~/components/shared/map/MapPointView";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Drone as DroneIcon, Loader2, Scale, TriangleAlert, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { LabelValue } from "~/components/shared/reporting";
import { Coordinates } from "~/components/shared/Coordinates";
import { PhotoGallery } from "~/components/shared/media";
import { formatDateTime } from "~/lib/datetime";
import { formatCurrency } from "~/lib/report-format";
import { MetaBadge, refundStatusMeta } from "~/components/shared/reporting";
import { useGetMaintenanceReportsQuery } from "~/stores/apis/admin/lockerOps";
import { useGetAdminRefundsQuery } from "~/stores/apis/admin/payments";
import { RepairLogDialog } from "../maintenance/RepairLogDialog";
import { canAssignPickup } from "./homePickupRules";
import {
  useApproveDroneWeightMismatchMutation,
  useAssignDronePickupMutation,
  useConfirmDroneParcelReturnMutation,
  useConfirmDroneReturnMutation,
  useFailDroneOrderMutation,
  useGetDroneOrdersByTicketQuery,
  useGetDronePickupCandidatesQuery,
  type DroneOrderTracking,
} from "~/stores/apis/admin/droneOrders";

// Lấy hàng tận nhà và mối nối đơn drone ↔ phiếu sự cố — phần của admin trong luồng:
// xem ai đang đi lấy hàng, gán tay KTV drone, thấy đơn đang bị sự cố nào chặn, và xác nhận
// đơn "giao không hoàn tất" (đóng đơn + hoàn tiền).

const FAILURE_REASONS = [
  "WEATHER",
  "DRONE_FAULT",
  "NO_DRONE_AVAILABLE",
  "SOURCE_LOCKER_FAULT",
  "DESTINATION_LOCKER_FAULT",
  "LANDING_PAD_FAULT",
  "FLIGHT_INCIDENT",
  "OPERATIONAL",
  "OTHER",
] as const;

function distance(meters: number | null | undefined): string | null {
  if (meters === null || meters === undefined) return null;
  return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`;
}

function apiMessage(error: unknown): string | undefined {
  return (error as { data?: { message?: string } })?.data?.message;
}

/** `data-tour` = neo hướng dẫn trên màn hình (data-tour) của khối. */
function Panel({ title, children, "data-tour": tour }: { title: string; children: React.ReactNode; "data-tour"?: string }) {
  return (
    <section className="space-y-3" data-tour={tour}>
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Nhãn theo ngôn ngữ giao diện; mã mới dùng nhãn server làm dự phòng. */
function useFailureReasonLabel() {
  const { t } = useTranslation();
  return (reason: string | null | undefined, serverLabel?: string | null) =>
    reason ? t(`admin.droneOrders.failureReason.${reason}`, { defaultValue: serverLabel ?? reason }) : serverLabel ?? null;
}

/** Đơn đã thanh toán nhưng đang bị sự cố chặn: lý do, phiếu sự cố, hạn tự đóng. */
export function IncidentBlockBanner({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const label = useFailureReasonLabel();
  const block = order.block;
  if (!block) return null;
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800">
      <span className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {t("admin.droneOrders.incident.blocked", { reason: label(block.reason, block.reasonLabel) })}
          {block.note ? ` · ${block.note}` : ""}
          {block.at ? ` · ${t("admin.droneOrders.incident.since", { time: formatDateTime(block.at) })}` : ""}
          {block.autoCloseAt
            ? ` · ${t("admin.droneOrders.incident.autoClose", { time: formatDateTime(block.autoCloseAt) })}`
            : ` · ${t("admin.droneOrders.incident.noAutoClose")}`}
        </span>
      </span>
      {block.ticketId ? (
        <TicketDetails ticketId={block.ticketId} />
      ) : null}
    </div>
  );
}

/** Lấy hàng tận nhà: điểm lấy, trạng thái, KTV; admin gán tay khi chưa ai cầm kiện. */
export function PickupPanel({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const { openMap, dialog: mapDialog } = useMapPointDialog();
  const pickup = order.pickup;
  if (!pickup) return null;
  const status = pickup.status ?? (order.paymentStatus === "PAID" ? "SEARCHING" : "AWAITING_PAYMENT");
  const assignable = canAssignPickup(order, pickup);
  const pickupPoint =
    pickup.latitude != null && pickup.longitude != null
      ? { lat: pickup.latitude, lng: pickup.longitude, title: pickup.address ?? undefined }
      : null;

  return (
    <Panel title={t("admin.droneOrders.section.pickup")} data-tour="drone-order-pickup">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <LabelValue label={t("admin.droneOrders.pickup.status")}>
          {t(`admin.droneOrders.pickup.statusLabel.${status}`, { defaultValue: status })}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.address")} className="col-span-2">
          {pickup.address}
          {pickupPoint ? (
            <>
              {" · "}
              <button type="button" onClick={() => openMap(pickupPoint)} className="underline underline-offset-2">
                {t("admin.droneOrders.pickup.openMap")}
              </button>
              {mapDialog}
            </>
          ) : null}
        </LabelValue>
        <LabelValue label={t("admin.orders.detail.droneInfo.coordinates")} className="col-span-2 sm:col-span-3">
          <Coordinates lat={pickup.latitude} lng={pickup.longitude} />
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.note")}>{pickup.note}</LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.technicianNote")}>{pickup.technicianNote}</LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.toSourceLocker")}>
          {distance(pickup.distanceToSourceLockerMeters)}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.technician")}>
          {pickup.technicianName ?? (pickup.technicianId ? `#${pickup.technicianId}` : null)}
          {pickup.technicianPhone ? ` · ${pickup.technicianPhone}` : ""}
          {pickup.technicianDistanceMeters !== null && pickup.technicianDistanceMeters !== undefined
            ? ` · ${t("admin.droneOrders.pickup.technicianDistance", {
                distance: distance(pickup.technicianDistanceMeters),
              })}`
            : ""}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.acceptedAt")}>
          {pickup.acceptedAt ? formatDateTime(pickup.acceptedAt) : null}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.pickedUpAt")}>
          {pickup.pickedUpAt ? formatDateTime(pickup.pickedUpAt) : null}
        </LabelValue>
        {pickup.status === "OFFERED" && pickup.offerExpiresAt ? (
          <LabelValue label={t("admin.droneOrders.pickup.offerExpiresAt")}>
            {formatDateTime(pickup.offerExpiresAt)}
          </LabelValue>
        ) : null}
        {pickup.failureReason ? (
          <LabelValue label={t("admin.droneOrders.pickup.failure")} className="col-span-2">
            {t(`admin.droneOrders.failureReason.${pickup.failureReason}`, {
              defaultValue: pickup.failureReason,
            })}
            {pickup.failureNote ? ` · ${pickup.failureNote}` : ""}
          </LabelValue>
        ) : null}
      </div>
      <PickupChecklist order={order} />
      {pickup.pickupPhotoUrl ? (
        <LabelValue label={t("admin.droneOrders.pickup.photo")}>
          <PhotoGallery
            title={t("admin.droneOrders.pickup.photoTitle", { code: order.orderCode ?? `#${order.orderId}` })}
            photos={[
              {
                key: "pickup",
                url: pickup.pickupPhotoUrl,
                alt: t("admin.droneOrders.pickup.photo"),
                time: pickup.pickupPhotoCapturedAt ? formatDateTime(pickup.pickupPhotoCapturedAt) : null,
                uploader: pickup.technicianName,
                deletable: false,
              },
            ]}
          />
        </LabelValue>
      ) : null}
      {assignable ? (
        <AssignTechnician
          orderId={order.orderId}
          current={pickup.technicianId ?? null}
          accepted={pickup.status === "ACCEPTED"}
        />
      ) : null}
    </Panel>
  );
}

const ANOMALIES = ["BOX_DENTED", "BOX_TORN", "WET", "POOR_PACKAGING", "NOT_INSPECTED", "OTHER"] as const;

function grams(value: number | null | undefined): string | null {
  return value === null || value === undefined ? null : `${value.toLocaleString("vi-VN")} g`;
}

function signedGrams(value: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("vi-VN")} g`;
}

/**
 * Checklist KTV làm tại nhà người gửi (F1-G15): cân + ảnh kiện trên cân, phụ phí cân lệch, người giao ký
 * xác nhận, điểm bất thường. Đơn cũ (chưa có checklist) không hiện khối này.
 */
function PickupChecklist({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const pickup = order.pickup;
  if (!pickup || pickup.weighedGrams === null || pickup.weighedGrams === undefined) return null;
  const anomalies = (pickup.anomalies ?? []).filter(Boolean);
  const photos = [
    pickup.scalePhotoUrl
      ? {
          key: "scale",
          url: pickup.scalePhotoUrl,
          alt: t("admin.droneOrders.pickup.checklist.scalePhoto"),
          time: pickup.weighedAt ? formatDateTime(pickup.weighedAt) : null,
          uploader: pickup.technicianName,
          deletable: false,
        }
      : null,
    pickup.signatureUrl
      ? {
          key: "signature",
          url: pickup.signatureUrl,
          alt: t("admin.droneOrders.pickup.checklist.signature"),
          time: pickup.pickedUpAt ? formatDateTime(pickup.pickedUpAt) : null,
          uploader: pickup.signerName ?? null,
          deletable: false,
        }
      : null,
  ].filter((photo): photo is NonNullable<typeof photo> => photo !== null);
  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3" data-tour="drone-order-pickup-checklist">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Scale className="h-4 w-4" />
        {t("admin.droneOrders.pickup.checklist.title")}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <LabelValue label={t("admin.droneOrders.pickup.checklist.weighed")}>
          {t("admin.droneOrders.pickup.checklist.weighedValue", {
            weight: grams(pickup.weighedGrams),
            declared: grams(order.parcelWeightGrams) ?? "—",
            count: pickup.weighCount ?? 1,
          })}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.checklist.surcharge")}>
          {pickup.weightSurcharge ? formatCurrency(pickup.weightSurcharge) : t("admin.droneOrders.pickup.checklist.noSurcharge")}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.pickup.checklist.signer")}>{pickup.signerName}</LabelValue>
        {pickup.status === "PICKED_UP" ? (
          <LabelValue label={t("admin.droneOrders.pickup.checklist.anomalies")} className="col-span-2 sm:col-span-3">
            {anomalies.length === 0 ? (
              t("admin.droneOrders.pickup.checklist.noAnomalies")
            ) : (
              <span className="flex flex-wrap gap-1.5">
                {anomalies.map((code) => (
                  <span key={code} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-800">
                    {(ANOMALIES as readonly string[]).includes(code)
                      ? t(`admin.droneOrders.pickup.checklist.anomaly.${code}`)
                      : code}
                  </span>
                ))}
              </span>
            )}
          </LabelValue>
        ) : null}
      </div>
      {photos.length > 0 ? (
        <PhotoGallery
          title={t("admin.droneOrders.pickup.checklist.photoTitle", { code: order.orderCode ?? `#${order.orderId}` })}
          photos={photos}
        />
      ) : null}
    </div>
  );
}

/**
 * Kiểm hàng ở trạm trước khi gắn lên drone (F1-G15): ảnh lúc nạp, lưu ý cho người vận hành, đối chiếu số cân ở
 * trạm với lúc lấy tại nhà. Lệch quá sai số thì đơn chưa phóng được tới khi admin bấm "Cho phóng".
 */
export function LoadingCheckPanel({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const check = order.loadingCheck;
  const [note, setNote] = useState("");
  const [approve, { isLoading }] = useApproveDroneWeightMismatchMutation();
  if (!check) return null;
  const mismatch = check.weightMismatchGrams;

  const submit = async () => {
    try {
      await approve({ orderId: order.orderId, note }).unwrap();
      toast.success(t("admin.droneOrders.loadingCheck.approved"));
      setNote("");
    } catch (error) {
      toast.error(t("admin.droneOrders.loadingCheck.approveFailed"), { description: apiMessage(error) });
    }
  };

  return (
    <Panel title={t("admin.droneOrders.section.loadingCheck")} data-tour="drone-order-loading-check">
      {mismatch !== null && check.weightMismatchPending ? (
        <div className="space-y-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-800">
          <p className="flex items-start gap-2 font-medium">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            {t("admin.droneOrders.loadingCheck.pending", {
              diff: signedGrams(mismatch),
              station: grams(check.stationWeighedGrams),
              home: grams(check.pickupWeighedGrams),
            })}
          </p>
          <div className="flex flex-wrap items-center gap-2" data-tour="drone-order-weight-approve">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              placeholder={t("admin.droneOrders.loadingCheck.notePlaceholder")}
              aria-label={t("admin.droneOrders.loadingCheck.notePlaceholder")}
              className="h-9 min-w-56 flex-1 rounded-md border bg-background px-2 text-sm text-foreground"
            />
            <Button size="sm" disabled={isLoading} onClick={submit}>
              {isLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
              {t("admin.droneOrders.loadingCheck.approve")}
            </Button>
          </div>
        </div>
      ) : null}
      {mismatch !== null && !check.weightMismatchPending ? (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {t("admin.droneOrders.loadingCheck.approvedLine", {
              diff: signedGrams(mismatch),
              by: check.weightMismatchApprovedByName ?? "—",
              time: check.weightMismatchApprovedAt ? formatDateTime(check.weightMismatchApprovedAt) : "—",
            })}
            {check.weightMismatchNote ? ` · ${check.weightMismatchNote}` : ""}
          </span>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <LabelValue label={t("admin.droneOrders.loadingCheck.homeWeight")}>{grams(check.pickupWeighedGrams)}</LabelValue>
        <LabelValue label={t("admin.droneOrders.loadingCheck.stationWeight")}>{grams(check.stationWeighedGrams)}</LabelValue>
        <LabelValue label={t("admin.droneOrders.loadingCheck.result")}>
          {check.stationWeighedGrams === null
            ? t("admin.droneOrders.loadingCheck.notLoaded")
            : mismatch === null
              ? t("admin.droneOrders.loadingCheck.withinTolerance")
              : signedGrams(mismatch)}
        </LabelValue>
        <LabelValue label={t("admin.droneOrders.loadingCheck.operatorNote")} className="col-span-2 sm:col-span-3">
          {check.operatorNote}
        </LabelValue>
      </div>
      {check.loadingPhotoUrl ? (
        <LabelValue label={t("admin.droneOrders.loadingCheck.photo")}>
          <PhotoGallery
            title={t("admin.droneOrders.loadingCheck.photoTitle", { code: order.orderCode ?? `#${order.orderId}` })}
            photos={[
              {
                key: "loading",
                url: check.loadingPhotoUrl,
                alt: t("admin.droneOrders.loadingCheck.photo"),
                time: check.loadingPhotoCapturedAt ? formatDateTime(check.loadingPhotoCapturedAt) : null,
                uploader: null,
                deletable: false,
              },
            ]}
          />
        </LabelValue>
      ) : null}
    </Panel>
  );
}

/** KTV đã nhận việc thì đây là đổi người, không phải gán mới (test 2026-10-29 vẫn ghi "gán tay"). */
function AssignTechnician({ orderId, current, accepted }: { orderId: number; current: number | null; accepted: boolean }) {
  const { t } = useTranslation();
  const { data, isFetching, isError, refetch } = useGetDronePickupCandidatesQuery(orderId, { pollingInterval: 15000 });
  const [assign, { isLoading }] = useAssignDronePickupMutation();
  const [selected, setSelected] = useState<number | "">("");
  const candidates = data?.data ?? [];
  // Chỉ gán được người đang trong ca và không bận việc khác.
  const available = candidates.filter((c) => c.onDuty && (!c.busy || c.technicianId === current));

  const submit = async () => {
    if (selected === "" || isFetching || !available.some(c => c.technicianId === selected)) return;
    try {
      await assign({ orderId, technicianId: selected }).unwrap();
      toast.success(t("admin.droneOrders.pickup.assigned"));
      setSelected("");
    } catch (error) {
      toast.error(t("admin.droneOrders.pickup.assignFailed"), { description: apiMessage(error) });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3">
      <span className="text-sm text-muted-foreground">
        {accepted
          ? t("admin.droneOrders.pickup.reassignHint")
          : t("admin.droneOrders.pickup.assignHint", { onDuty: candidates.filter((c) => c.onDuty).length })}
      </span>
      <select
        disabled={isLoading || isFetching || isError}
        aria-label={t("admin.droneOrders.pickup.assignLabel")}
        className="h-9 min-w-56 flex-1 rounded-md border bg-background px-2 text-sm"
        value={selected}
        onChange={(event) => setSelected(event.target.value === "" ? "" : Number(event.target.value))}
      >
        <option value="">
          {isFetching && candidates.length === 0
            ? t("admin.droneOrders.pickup.loadingCandidates")
            : available.length === 0
              ? t("admin.droneOrders.pickup.noCandidates")
              : t("admin.droneOrders.pickup.chooseTechnician")}
        </option>
        {available.map((c) => (
          <option key={c.technicianId} value={c.technicianId}>
            {c.name ?? `#${c.technicianId}`}
            {c.distanceMeters !== null ? ` · ${distance(c.distanceMeters)}` : ""}
            {c.locationFresh ? "" : ` · ${t("admin.droneOrders.pickup.staleLocation")}`}
          </option>
        ))}
      </select>
      {isError && <Button variant="outline" size="sm" onClick={refetch}>{t("common.retry")}</Button>}
      <Button size="sm" disabled={isLoading || isFetching || isError || !available.some(c => c.technicianId === selected)} onClick={submit}>
        {isLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <UserCheck className="mr-1 h-4 w-4" />}
        {accepted ? t("admin.droneOrders.pickup.reassign") : t("admin.droneOrders.pickup.assign")}
      </Button>
    </div>
  );
}

/**
 * Admin xác nhận một đơn chưa vào ô nhận là "giao không hoàn tất": đóng đơn, nhả drone/ô nhận,
 * báo người gửi qua app + email và tạo yêu cầu hoàn tiền. Lý do mặc định là lý do đơn đang bị chặn.
 */
export function CloseAsFailedForm({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const label = useFailureReasonLabel();
  const [failOrder, { isLoading }] = useFailDroneOrderMutation();
  const [reason, setReason] = useState<string>(order.block?.reason ?? "DRONE_FAULT");
  const [note, setNote] = useState("");
  const noteRequired = reason === "OTHER";
  // Lý do hệ thống tự phát hiện (vd. LAUNCH_OVERDUE) không nằm trong danh sách chọn tay.
  const reasons = FAILURE_REASONS.includes(reason as (typeof FAILURE_REASONS)[number])
    ? FAILURE_REASONS
    : [reason, ...FAILURE_REASONS];

  const submit = async () => {
    const trimmed = note.trim();
    if (noteRequired && !trimmed) {
      toast.error(t("admin.droneOrders.closeAsFailed.noteRequired"));
      return;
    }
    if (!confirm(t("admin.droneOrders.closeAsFailed.confirm", { code: order.orderCode }))) return;
    try {
      await failOrder({ orderId: order.orderId, reason, note: trimmed || undefined }).unwrap();
      toast.success(t("admin.droneOrders.closeAsFailed.success", { code: order.orderCode }));
    } catch (error) {
      toast.error(t("admin.droneOrders.closeAsFailed.failed"), { description: apiMessage(error) });
    }
  };

  return (
    <Panel title={t("admin.droneOrders.section.closeAsFailed")} data-tour="drone-order-close-failed">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3">
        <select
          aria-label={t("admin.droneOrders.closeAsFailed.reasonLabel")}
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          {reasons.map((code) => (
            <option key={code} value={code}>
              {label(code)}
            </option>
          ))}
        </select>
        <input
          aria-label={t("admin.droneOrders.closeAsFailed.noteLabel")}
          className="h-9 min-w-48 flex-1 rounded-md border bg-background px-2 text-sm"
          maxLength={500}
          placeholder={
            noteRequired
              ? t("admin.droneOrders.closeAsFailed.notePlaceholderRequired")
              : t("admin.droneOrders.notePlaceholderOptional")
          }
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <Button variant="destructive" size="sm" disabled={isLoading} onClick={submit}>
          {isLoading ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <TriangleAlert className="mr-1 h-4 w-4" />
          )}
          {t("admin.droneOrders.closeAsFailed.submit")}
        </Button>
      </div>
    </Panel>
  );
}

/** Phiếu sự cố này đang chặn / đã làm hỏng những đơn drone nào — nhúng vào hồ sơ phiếu. */
export function DroneOrdersByTicket({ ticketId }: { ticketId: number }) {
  const { t } = useTranslation();
  const label = useFailureReasonLabel();
  const { data, isLoading, isError, refetch } = useGetDroneOrdersByTicketQuery(ticketId, { pollingInterval: 15000 });
  const orders = data?.data ?? [];
  if (isLoading) return <Loader2 className="h-4 w-4 animate-spin" />;
  if (isError) return <Button variant="outline" onClick={refetch}>{t("admin.droneOrders.incident.loadFailed")}</Button>;
  if (orders.length === 0) return null;
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900">
      <p className="font-semibold">{t("admin.droneOrders.incident.affectedOrders", { count: orders.length })}</p>
      <ul className="mt-1 space-y-1">
        {orders.map((order) => (
          <li key={order.orderId}>
            <Link to={`/admin/drone-orders?orderId=${order.orderId}`} className="font-mono underline underline-offset-2">
              {order.orderCode}
            </Link>
            {" — "}
            {order.failure
              ? t("admin.droneOrders.incident.failedBecause", {
                  reason: label(order.failure.reason, order.failure.reasonLabel),
                })
              : order.block
                ? t("admin.droneOrders.incident.blocked", {
                    reason: label(order.block.reason, order.block.reasonLabel),
                  })
                : order.deliveryStage}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TicketDetails({ ticketId }: { ticketId: number }) {
  const { t } = useTranslation();
  const { data } = useGetMaintenanceReportsQuery(undefined, { pollingInterval: 15000 });
  const report = data?.data?.find(r => r.id === ticketId);
  return <div className="flex flex-wrap items-center gap-2">
    <Link
      to={`/admin/drone-maintenance?reportId=${ticketId}`}
      className="font-medium underline underline-offset-2 hover:opacity-80"
    >
      {t("admin.droneOrders.incident.ticket", { id: ticketId })}
    </Link>
    {report ? <span>· {t(`admin.maintenance.status.${report.status === "RESOLVED" ? "resolved" : report.status === "IN_PROGRESS" ? "inProgress" : "openAwaitingTech"}`)}</span> : null}
    <RepairLogDialog reportId={ticketId} title={report?.title ?? `RPT-${ticketId}`} report={report} />
  </div>;
}

export function FailurePanel({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const label = useFailureReasonLabel();
  const { data, isLoading, isError, refetch } = useGetAdminRefundsQuery({ orderId: order.orderId, size: 100 }, { skip: !order.failure, pollingInterval: 15000 });
  if (!order.failure) return null;
  const failure = order.failure;
  return <Panel title={t("admin.droneOrders.incident.failureTitle")}>
    <p className="text-sm">{label(failure.reason, failure.reasonLabel)}{failure.note ? ` · ${failure.note}` : ""}</p>
    {failure.ticketId != null && <TicketDetails ticketId={failure.ticketId} />}
    {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
    {isError && <Button variant="outline" onClick={refetch}>{t("admin.droneOrders.incident.refundLoadFailed")}</Button>}
    {data?.data?.content?.map(refund => <div key={refund.id} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t("admin.droneOrders.incident.refund", { id: refund.id })} · {formatCurrency(refund.amount)}</span>
      <MetaBadge meta={refundStatusMeta(refund.status)} />
      {refund.rejectionReason && <span>{refund.rejectionReason}</span>}
    </div>)}
    <Link className="text-sm underline" to={`/admin/payments?tab=refunds&orderId=${order.orderId}`}>{t("admin.droneOrders.incident.openRefunds")}</Link>
  </Panel>;
}

/** Kiện của đơn không giao được: đang ở đâu, và admin xác nhận đã trả cho người gửi. */
/** Đơn có drone đang bay về trạm / quá hạn về mà chưa ai xác nhận (F1-G19). */
export function returnFlightPending(order: DroneOrderTracking): boolean {
  return order.returnFlight?.confirmable === true;
}

const RETURN_SOURCE_KEYS: Record<string, string> = {
  TECHNICIAN: "admin.droneOrders.returnFlight.source.technician",
  ADMIN: "admin.droneOrders.returnFlight.source.admin",
  TELEMETRY: "admin.droneOrders.returnFlight.source.telemetry",
  SIMULATOR: "admin.droneOrders.returnFlight.source.simulator",
  // F1-G23 — KTV tủ phụ trách trạm về xác nhận trên app KTV tủ.
  STATION_TECHNICIAN: "admin.droneOrders.returnFlight.source.stationTechnician",
};

/**
 * F1-G19 — drone bay về trạm nhà sau khi thả hàng. KTV đã phóng chuyến — hoặc KTV tủ phụ trách trạm về (F1-G23) —
 * xác nhận trên app; admin xác nhận thay khi không ai liên lạc được. Quá hạn ⇒ drone đã chuyển "Gặp sự cố" kèm phiếu, vẫn xác nhận về được.
 */
export function ReturnFlightPanel({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const [confirmReturn, { isLoading }] = useConfirmDroneReturnMutation();
  const [battery, setBattery] = useState("");
  const [note, setNote] = useState("");
  const ret = order.returnFlight;
  if (!ret || ret.status === "CLOSED") return null;
  const station = ret.stationName ?? (ret.stationLockerId ? `#${ret.stationLockerId}` : t("admin.droneOrders.returnFlight.homeStation"));

  if (ret.status === "RETURNED") {
    return (
      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-700" data-tour="drone-order-return-flight">
        {/* F1-G22 — icon drone đã đậu ở trạm (tủ gửi). */}
        <DroneIcon className="mr-1.5 inline h-4 w-4 align-[-3px]" aria-hidden />
        {t("admin.droneOrders.returnFlight.returned", { station, time: formatDateTime(ret.returnedAt) })}
        {" · "}
        {RETURN_SOURCE_KEYS[ret.confirmSource ?? ""] ? t(RETURN_SOURCE_KEYS[ret.confirmSource ?? ""]) : ret.confirmSource}
        {ret.confirmedByName ? ` (${ret.confirmedByName})` : ""}
        {ret.batteryPercent != null ? ` · ${t("admin.droneOrders.returnFlight.battery", { value: ret.batteryPercent })}` : ""}
        {ret.overdueAt ? ` · ${t("admin.droneOrders.returnFlight.wasOverdue")}` : ""}
        {ret.note ? ` · ${ret.note}` : ""}
      </div>
    );
  }

  const overdue = ret.status === "OVERDUE";
  const value = Number(battery);
  const batteryValid = battery.trim() !== "" && Number.isInteger(value) && value >= 0 && value <= 100;

  const submit = async () => {
    if (!batteryValid) return;
    if (!confirm(t("admin.droneOrders.returnFlight.confirm", { code: order.orderCode, drone: order.droneCode ?? `#${order.droneUnitId}` }))) return;
    try {
      await confirmReturn({ orderId: order.orderId, batteryPercent: value, note: note.trim() || undefined }).unwrap();
      toast.success(t("admin.droneOrders.returnFlight.success", { drone: order.droneCode ?? `#${order.droneUnitId}` }));
      setBattery("");
      setNote("");
    } catch (error) {
      toast.error(t("admin.droneOrders.returnFlight.failed"), { description: apiMessage(error) });
    }
  };

  return (
    <Panel title={t("admin.droneOrders.section.returnFlight")} data-tour="drone-order-return-flight">
      <div
        className={
          overdue
            ? "space-y-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3"
            : "space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3"
        }
      >
        <p className={overdue ? "text-sm text-rose-800" : "text-sm text-sky-800"}>
          {/* F1-G22 — icon drone đang bay về trạm (tủ gửi). */}
          <DroneIcon className="mr-1.5 inline h-4 w-4 align-[-3px]" aria-hidden />
          {overdue
            ? t("admin.droneOrders.returnFlight.overdue", { drone: order.droneCode ?? `#${order.droneUnitId}`, station, time: formatDateTime(ret.overdueAt) })
            : t("admin.droneOrders.returnFlight.inProgress", { drone: order.droneCode ?? `#${order.droneUnitId}`, station, time: formatDateTime(ret.startedAt) })}
          {!overdue && ret.deadlineAt ? ` ${t("admin.droneOrders.returnFlight.deadline", { time: formatDateTime(ret.deadlineAt) })}` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          {overdue ? t("admin.droneOrders.returnFlight.overdueHint") : t("admin.droneOrders.returnFlight.hint")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={t("admin.droneOrders.returnFlight.batteryLabel")}
            className="h-9 w-32 rounded-md border bg-background px-2 text-sm"
            inputMode="numeric"
            min={0}
            max={100}
            type="number"
            placeholder={t("admin.droneOrders.returnFlight.batteryPlaceholder")}
            value={battery}
            onChange={(event) => setBattery(event.target.value)}
          />
          <input
            aria-label={t("admin.droneOrders.returnFlight.noteLabel")}
            className="h-9 min-w-48 flex-1 rounded-md border bg-background px-2 text-sm"
            maxLength={500}
            placeholder={t("admin.droneOrders.notePlaceholderOptional")}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Button size="sm" disabled={isLoading || !batteryValid} onClick={submit}>
            {isLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
            {t("admin.droneOrders.returnFlight.confirmButton")}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export function ParcelReturnPanel({ order }: { order: DroneOrderTracking }) {
  const { t } = useTranslation();
  const [confirmReturn, { isLoading }] = useConfirmDroneParcelReturnMutation();
  const [note, setNote] = useState("");

  if (order.parcelReturnedAt) {
    return (
      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-700">
        {t("admin.droneOrders.parcelReturn.returnedAt", { time: formatDateTime(order.parcelReturnedAt) })}
        {order.parcelReturnNote ? ` · ${order.parcelReturnNote}` : ""}
      </div>
    );
  }

  const submit = async () => {
    if (!confirm(t("admin.droneOrders.parcelReturn.confirm", { code: order.orderCode }))) return;
    try {
      await confirmReturn({ orderId: order.orderId, note: note.trim() || undefined }).unwrap();
      toast.success(t("admin.droneOrders.parcelReturn.success", { code: order.orderCode }));
    } catch (error) {
      toast.error(t("admin.droneOrders.parcelReturn.failed"), {
        description: apiMessage(error) ?? t("admin.droneOrders.parcelReturn.failedHint"),
      });
    }
  };

  return (
    <Panel title={t("admin.droneOrders.section.parcelReturn")} data-tour="drone-order-return">
      <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
        <p className="text-sm text-amber-800">
          {order.parcelHeldAt === "SOURCE_BOX"
            ? order.sourceBoxNumber
              ? t("admin.droneOrders.parcelReturn.inSourceBoxNumber", { number: order.sourceBoxNumber })
              : t("admin.droneOrders.parcelReturn.inSourceBox")
            : t("admin.droneOrders.parcelReturn.heldByFlightTeam")}{" "}
          {t("admin.droneOrders.parcelReturn.sender", { name: order.customerName ?? "—" })}
          {order.customerPhone ? ` · ${order.customerPhone}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={t("admin.droneOrders.parcelReturn.noteLabel")}
            className="h-9 min-w-48 flex-1 rounded-md border bg-background px-2 text-sm"
            maxLength={500}
            placeholder={t("admin.droneOrders.notePlaceholderOptional")}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Button size="sm" disabled={isLoading} onClick={submit}>
            {isLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
            {t("admin.droneOrders.parcelReturn.confirmButton")}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

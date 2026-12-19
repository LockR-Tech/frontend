import { useEffect, useMemo, useRef, useState } from "react";
import { localizeServerNote } from "~/lib/server-note";
import { AppLoading } from "~/components/ui/app-loading";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Loader2, MapPin, Drone as DroneIcon, RefreshCw, Route, TriangleAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useWebSocket } from "@/hooks/useWebSocket";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { PageHeader } from "~/components/shared/page-header";
import { CardFilterChip } from "~/components/shared/card-filter-chip";
import { scrollToList } from "~/lib/scroll-to-list";
import { useMapPointDialog, type MapPoint } from "~/components/shared/map/MapPointView";
import {
  LabelValue,
  MetaBadge,
  deliveryStageMeta,
  orderPaymentStatusMeta,
  orderStatusMeta,
  paymentMethodMeta,
  type BadgeMeta,
} from "~/components/shared/reporting";
import { formatDateTime } from "~/lib/datetime";
import { formatCurrency } from "~/lib/report-format";
import {
  findDroneIncidentForOrder,
  useGetDroneIncidentsQuery,
  type DroneParcelIncident,
} from "~/stores/apis/admin/droneIncidents";
import {
  useGetDroneOrderQuery,
  useGetDroneFlightTrackQuery,
  type DroneJourneyEvent,
  type DroneLockerPoint,
  type DroneOrderTracking,
} from "~/stores/apis/admin/droneOrders";
import { DroneJourneyTimeline } from "./DroneJourneyTimeline";
import { useGetAdminDroneOrderListQuery } from "./droneOrderListApi";
import { DroneTrackingMap } from "./DroneTrackingMap";
import { DroneFlightTrackPanel } from "./DroneFlightTrackPanel";
import { OrderFlightLogsPanel } from "../flight-logs/OrderFlightLogsPanel";
import { hasLivePositionFeed, useLivePosition } from "./livePosition";
import { DronePositionValue } from "./DronePosition";
import { Coordinates } from "~/components/shared/Coordinates";
import { LiveCameraPanel } from "./LiveCameraPanel";
import { isDroneLogEntry, isPickupCodeEvent, pickupCodeEvent, sentAt, stageTimes } from "./journey";
import {
  PickupPanel,
  IncidentBlockBanner,
  CloseAsFailedForm,
  FailurePanel,
  LoadingCheckPanel,
  ParcelReturnPanel,
  ReturnFlightPanel,
  returnFlightPending,
} from "./HomePickupPanels";
import { canCloseAsFailed } from "./homePickupRules";
import { CANCEL_REASON_LABELS, PARCEL_CATEGORY_LABELS, grams, parcelSize, routeDistance } from "./format";
import { LockerWeatherOverview, RouteWeatherPanel } from "./WeatherPanels";
import { HistoryLocation } from "../orders/components/HistoryLocation";
import { AlertDot } from "~/components/shared/AlertDot";

/** Danh sách hỏi lại server sau mỗi khoảng này để chặng mới tự hiện, không cần tải lại trang. */
const LIST_POLL_MS = 5000;
const DETAIL_POLL_MS = 3000;

const FINISHED_STATUSES = new Set(["COMPLETED", "CANCELED", "EXPIRED"]);
const FLIGHT_ENDED_STAGES = new Set(["READY_FOR_PICKUP", "DELIVERED", "COMPLETED", "FAILED", "CANCELED", "CANCELLED", "EXPIRED", "DROP_REPORTED"]);
const FLIGHT_ENDED_MISSION_STATUSES = new Set(["DEPOSITED", "CANCELED", "FAILED", "DROP_REPORTED"]);
function isFlightEnded(order: DroneOrderTracking): boolean {
  return FINISHED_STATUSES.has(order.status) || order.status === "STORING" || FLIGHT_ENDED_STAGES.has(order.deliveryStage ?? "") || FLIGHT_ENDED_MISSION_STATUSES.has(order.missionStatus ?? "");
}

type Scope = "active" | "finished" | "all";
/** Nhóm đang xem: một phạm vi, hoặc một thẻ số (chờ điều phối / đang bay) nằm trong "đang thực hiện". */
type View = Scope | "waiting" | "inFlight";
const VIEWS: View[] = ["active", "finished", "all", "waiting", "inFlight"];
const FLIGHT_STAGES = ["LAUNCHING", "DEPARTED", "EN_ROUTE", "APPROACHING", "ARRIVED"];

const SCOPES: { value: Scope; labelKey: string }[] = [
  { value: "active", labelKey: "admin.droneOrders.scope.active" },
  { value: "finished", labelKey: "admin.droneOrders.scope.finished" },
  { value: "all", labelKey: "common.all" },
];

// Giá trị là khoá i18n; dịch lúc render.
const MISSION_STATUS_LABELS: Record<string, string> = {
  AWAITING_LOADING: "admin.droneOrders.missionStatus.awaitingLoading",
  READY_TO_LAUNCH: "admin.droneOrders.missionStatus.readyToLaunch",
  LAUNCHING: "admin.droneOrders.missionStatus.launching",
  DEPARTED: "admin.droneOrders.missionStatus.departed",
  EN_ROUTE: "admin.droneOrders.missionStatus.enRoute",
  APPROACHING: "admin.droneOrders.missionStatus.approaching",
  ARRIVED: "admin.droneOrders.missionStatus.arrived",
  DEPOSITED: "admin.droneOrders.missionStatus.deposited",
  CANCELED: "admin.droneOrders.missionStatus.canceled",
  FAILED: "admin.droneOrders.missionStatus.failed",
  DROP_REPORTED: "admin.droneOrders.missionStatus.dropReported",
};

/** Kiện bị báo rơi: máy trạng thái giao hàng dừng, việc tiếp theo nằm ở trang Sự cố rơi kiện. */
function isDropReported(order: DroneOrderTracking): boolean {
  return order.deliveryStage === "DROP_REPORTED" || order.missionStatus === "DROP_REPORTED";
}

function incidentLink(order: DroneOrderTracking): string {
  return `/admin/drone-incidents?order=${encodeURIComponent(order.orderCode)}`;
}

// Trạng thái của sự cố (phương án, khiếu nại, đã xong) xét trước trạng thái thu hồi: trước đây kiện đã xác
// minh / đã về kho che mất "Chờ khách phản hồi", "Khách khiếu nại", "Đang thực hiện phương án".
function getIncidentReadableStatus(incident: DroneParcelIncident, t: TFunction): string {
  if (incident.status === "CLOSED") return t("admin.droneOrders.page.incidentStatus.closed");
  if (incident.status === "RESOLVED") return t("admin.droneIncidents.status.resolved");
  if (incident.status === "DISPUTED") return t("admin.droneOrders.page.incidentStatus.disputed");
  if (incident.status === "RESOLUTION_PROPOSED" || incident.status === "AWAITING_CUSTOMER_RESPONSE")
    return t("admin.droneOrders.page.incidentStatus.awaitingCustomer");
  if (incident.status === "RESOLUTION_IN_PROGRESS")
    return incident.compensationStatus === "PROCESSING"
      ? t("admin.droneOrders.page.incidentStatus.payingCompensation")
      : t("admin.droneOrders.page.incidentStatus.resolutionInProgress");
  if (incident.status === "MANUAL_INTERVENTION_REQUIRED") return t("admin.droneIncidents.status.manualInterventionRequired");
  if (incident.recoveryStatus === "SUBMITTED") return t("admin.droneIncidents.status.awaitingAdminReview");
  if (incident.parcelStatus === "RETURNED_TO_HUB") return t("admin.droneOrders.page.incidentStatus.returnedToHub");
  if (incident.recoveryStatus === "VERIFIED") return t("admin.droneOrders.page.incidentStatus.verified");
  if (incident.recoveryStatus === "SEARCHING") return t("admin.droneOrders.page.incidentStatus.searching");
  if (incident.recoveryStatus === "ACCEPTED") return t("admin.droneOrders.page.incidentStatus.accepted");
  // OFFERED: hệ thống đã báo KTV quanh vùng, chờ một người bấm "Nhận việc" — như đã giao, chờ KTV nhận.
  if (incident.recoveryStatus === "ASSIGNED" || incident.recoveryStatus === "OFFERED")
    return t("admin.droneOrders.page.incidentStatus.assigned");
  if (incident.recoveryStatus === "AWAITING_ASSIGNMENT" || incident.recoveryStatus === "OPEN" || incident.status === "REPORTED")
    return t("admin.droneOrders.page.incidentStatus.awaitingDispatch");
  return incident.status;
}

function getIncidentStatusBadgeClass(incident: DroneParcelIncident): string {
  if (incident.status === "RESOLVED" || incident.status === "CLOSED") {
    return "bg-emerald-100 text-emerald-800 border-emerald-300";
  }
  if (incident.status === "DISPUTED" || incident.status === "MANUAL_INTERVENTION_REQUIRED") {
    return "bg-rose-100 text-rose-800 border-rose-300";
  }
  if (incident.status === "RESOLUTION_IN_PROGRESS") {
    return "bg-purple-100 text-purple-800 border-purple-300";
  }
  if (incident.recoveryStatus === "ASSIGNED" || incident.recoveryStatus === "SUBMITTED"
    || incident.recoveryStatus === "VERIFIED" || incident.parcelStatus === "RETURNED_TO_HUB"
    || incident.status === "AWAITING_ADMIN_REVIEW" || incident.status === "AWAITING_CUSTOMER_RESPONSE"
    || incident.status === "RESOLUTION_PROPOSED") {
    return "bg-amber-100 text-amber-800 border-amber-300";
  }
  if (incident.recoveryStatus === "SEARCHING" || incident.recoveryStatus === "ACCEPTED") {
    return "bg-blue-100 text-blue-800 border-blue-300";
  }
  if (incident.status === "RESOLUTION_IN_PROGRESS" || incident.compensationStatus === "PROCESSING") {
    return "bg-purple-100 text-purple-800 border-purple-300";
  }
  return "bg-rose-100 text-rose-800 border-rose-300";
}

/** Chặng drone đã phóng — chỉ ở các chặng này mới báo được chuyến bay thất bại. */
const IN_FLIGHT_STAGES = new Set(["LAUNCHING", "DEPARTED", "EN_ROUTE", "APPROACHING", "ARRIVED"]);

// Khớp DroneOrderMaintenanceService.cancelReasonLabel ở backend. Giá trị là khoá i18n.
function isFinished(order: DroneOrderTracking): boolean {
  return FINISHED_STATUSES.has(order.status);
}

/**
 * Đơn đã kết thúc thì trạng thái đơn quyết định nhãn: backend giữ
 * `deliveryStage = READY_FOR_PICKUP` sau khi khách lấy hàng.
 */
/**
 * Đơn đã đóng nhưng kiện còn chờ trả cho người gửi, hoặc drone chưa được xác nhận đã bay về trạm (F1-G19),
 * vẫn là việc đang phải làm.
 */
function needsAction(order: DroneOrderTracking): boolean {
  return !isFinished(order) || order.parcelReturnPending === true || returnFlightPending(order);
}

function isFlightFailure(order: DroneOrderTracking): boolean {
  if (isDropReported(order)) return false;
  return order.status === "CANCELED" && order.deliveryStage === "FAILED";
}

function stageMeta(order: DroneOrderTracking): BadgeMeta {
  if (isDropReported(order)) return deliveryStageMeta("DROP_REPORTED");
  // Chuyến bay thất bại đóng đơn là CANCELED, nhưng không phải "đã huỷ".
  if (isFlightFailure(order)) return deliveryStageMeta("FAILED");
  return isFinished(order)
    ? orderStatusMeta(order.status)
    : deliveryStageMeta(order.deliveryStage);
}

function lockerName(
  point: DroneLockerPoint | null,
  fallbackId: number | null,
  t: TFunction,
): string {
  if (point?.name && point.code) return `${point.name} (${point.code})`;
  if (point?.name || point?.code) return (point.name ?? point.code) as string;
  return fallbackId
    ? t("admin.droneOrders.locker.nameNotFound")
    : t("admin.droneOrders.undetermined");
}

function checklist(value: boolean | null, t: TFunction): string {
  if (value === null || value === undefined) return t("admin.droneOrders.checklist.notChecked");
  return value ? t("admin.droneOrders.checklist.passed") : t("admin.droneOrders.checklist.failed");
}

function journeyTitle(event: DroneJourneyEvent, t: TFunction): string {
  // Xác nhận nạp hàng được ghi là ACCEPTED → ACCEPTED.
  if (event.fromStage === "ACCEPTED" && event.toStage === "ACCEPTED") {
    return t("admin.droneOrders.journey.loaded");
  }
  // F1-G21 — mốc chặng drone bay về trạm (bắt đầu về / đã về / quá hạn / đóng).
  if (event.toStage === "DRONE_RETURN") return t("admin.droneOrders.journey.droneReturn");
  if (isPickupCodeEvent(event)) return t("admin.droneOrders.journey.pickupCodeSent");
  if (!event.fromStage && event.toStage === "AWAITING_DISPATCH") {
    return t("admin.droneOrders.journey.created");
  }
  if (FINISHED_STATUSES.has(event.toStage)) return orderStatusMeta(event.toStage).label;
  return deliveryStageMeta(event.toStage).label;
}

/** Icon của mốc không do drone làm: theo trạng thái đơn khi đơn đã đóng, còn lại theo chặng. */
function journeyIcon(event: DroneJourneyEvent): React.ElementType {
  if (FINISHED_STATUSES.has(event.toStage)) return orderStatusMeta(event.toStage).icon;
  return deliveryStageMeta(event.toStage).icon;
}

export default function DroneOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Giữ trên URL để xem chi tiết đơn xong bấm quay lại vẫn đúng nhóm đang xem.
  const viewParam = searchParams.get("view") as View | null;
  const view: View = viewParam && VIEWS.includes(viewParam) ? viewParam : "active";
  const scope: Scope = view === "waiting" || view === "inFlight" ? "active" : view;
  const setView = (next: View) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === "active") params.delete("view");
        else params.set("view", next);
        return params;
      },
      { replace: true },
    );
  const listRef = useRef<HTMLDivElement>(null);
  // Bấm thẻ số ⇒ danh sách chỉ còn đúng các đơn được đếm vào thẻ đó.
  const showView = (next: View) => {
    setView(next);
    scrollToList(listRef.current);
  };
  // "Đang thực hiện" chỉ xin nhiệm vụ đang chạy; hai nhóm còn lại cần cả lịch sử
  const { data, isLoading, isFetching, isError, refetch } = useGetAdminDroneOrderListQuery(
    { includeFinished: scope !== "active" },
    { pollingInterval: LIST_POLL_MS },
  );
  const { data: incidentResp } = useGetDroneIncidentsQuery(undefined, {
    pollingInterval: LIST_POLL_MS,
  });
  const incidents = useMemo(() => incidentResp?.data ?? [], [incidentResp]);

  const { subscribe } = useWebSocket({ autoConnect: true });

  useEffect(() => {
    if (!subscribe) return;
    const subOrders = subscribe<any>("/topic/orders", () => refetch());
    const subNotif = subscribe<any>("/topic/notifications", (msg) => {
      if (
        msg?.type?.includes?.("DRONE") ||
        msg?.type?.includes?.("DELIVERY") ||
        msg?.type?.includes?.("ORDER")
      ) {
        refetch();
      }
    });
    return () => {
      subOrders?.unsubscribe();
      subNotif?.unsubscribe();
    };
  }, [subscribe, refetch]);

  useEffect(() => {
    const requestedId = Number(searchParams.get("orderId"));
    if (Number.isSafeInteger(requestedId) && requestedId > 0) {
      navigate(`/admin/drone-orders/${requestedId}`, { replace: true });
    }
  }, [navigate, searchParams]);

  const orders = useMemo(() => data?.data ?? [], [data]);
  // Thẻ và danh sách dùng chung điều kiện nên số trên thẻ luôn bằng số dòng khi bấm vào.
  const isWaiting = (o: (typeof orders)[number]) => !isFinished(o) && o.deliveryStage === "AWAITING_DISPATCH";
  const isFlying = (o: (typeof orders)[number]) => !isFinished(o) && FLIGHT_STAGES.includes(o.deliveryStage ?? "");
  const counts = useMemo(
    () => ({
      active: orders.filter(needsAction).length,
      inFlight: orders.filter(isFlying).length,
      waiting: orders.filter(isWaiting).length,
      // Nhóm "đang thực hiện" không tải đơn đã kết thúc nên chưa biết con số này
      finished: scope === "active" ? null : orders.filter((o) => !needsAction(o)).length,
    }),
    [orders, scope],
  );

  // Backend đã sắp theo lần cập nhật gần nhất: đơn vừa đổi chặng nằm trên cùng.
  const visible = orders.filter((o) =>
    view === "waiting"
      ? isWaiting(o)
      : view === "inFlight"
        ? isFlying(o)
        : view === "all"
          ? true
          : view === "active"
            ? needsAction(o)
            : !needsAction(o),
  );
  const cardLabel: Partial<Record<View, string>> = {
    waiting: t("admin.droneOrders.stats.waiting"),
    inFlight: t("admin.droneOrders.stats.inFlight"),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.droneOrders.title")}
        description={t("admin.droneOrders.description")}
      />

      <LockerWeatherOverview />


      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-tour="drone-orders-stats">
          <StatCard
            label={t("admin.droneOrders.scope.active")}
            value={counts.active}
            color="text-primary"
            active={view === "active"}
            onClick={() => showView("active")}
          />
          <StatCard
            label={t("admin.droneOrders.stats.waiting")}
            value={counts.waiting}
            color="text-amber-700"
            active={view === "waiting"}
            onClick={() => showView("waiting")}
          />
          <StatCard
            label={t("admin.droneOrders.stats.inFlight")}
            value={counts.inFlight}
            color="text-sky-700"
            active={view === "inFlight"}
            onClick={() => showView("inFlight")}
          />
          <StatCard
            label={t("admin.droneOrders.scope.finished")}
            value={counts.finished ?? "—"}
            color="text-muted-foreground"
            hint={counts.finished == null ? t("admin.droneOrders.stats.finishedHint") : undefined}
            active={view === "finished"}
            onClick={() => showView("finished")}
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} data-tour="drone-orders-refresh">
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          {t("button.refresh")}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" data-tour="drone-orders-scopes">
        {SCOPES.map((s) => {
          const active = view === s.value;
          return (
            <button
              key={s.value}
              onClick={() => setView(s.value)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                active
                  ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                  : "border-border/50 bg-background text-muted-foreground hover:border-border/70"
              }`}
            >
              {t(s.labelKey)}
            </button>
          );
        })}
        {cardLabel[view] && (
          <CardFilterChip label={cardLabel[view]!} count={visible.length} onClear={() => setView("active")} />
        )}
      </div>
      <div ref={listRef} className="scroll-mt-4" />

      {isLoading ? (
        <div className="flex justify-center py-16 text-muted-foreground">
          <AppLoading size={110} />
        </div>
      ) : isError && orders.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 text-center text-sm text-muted-foreground">
            {t("admin.droneOrders.list.loadFailed")}
            <div className="mt-3">
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                {t("common.retry")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 text-center text-sm text-muted-foreground">
            <DroneIcon className="mx-auto mb-3 h-8 w-8 opacity-40" />
            {orders.length === 0
              ? t("admin.droneOrders.list.emptyAll")
              : t("admin.droneOrders.list.emptyScope")}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm" data-tour="drone-orders-list">
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.orderCode")}</th>
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.route")}</th>
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.stage")}</th>
                  <th className="px-4 py-3 font-medium">Drone</th>
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.dispatcher")}</th>
                  <th className="px-4 py-3 font-medium">{t("common.payment")}</th>
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.createdAt")}</th>
                  <th className="px-4 py-3 font-medium">{t("admin.droneOrders.columns.updatedAt")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order, index) => {
                  const incident = findDroneIncidentForOrder(incidents, order.orderId, order.orderCode);
                  const ticketId = order.block?.ticketId ?? order.failure?.ticketId ?? null;
                  return (
                  <tr
                    key={order.orderId}
                    data-tour={index === 0 ? "drone-orders-first-row" : undefined}
                    onClick={() => navigate(`/admin/drone-orders/${order.orderId}`)}
                    className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      {/* Chấm đỏ: drone đang bay — cùng điều kiện chấm trên sidebar */}
                      {isFlying(order) && (
                        <AlertDot inline label={t("admin.droneOrders.rowAlert")} className="mr-1.5 -mt-0.5" />
                      )}
                      {order.orderCode}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">
                        {lockerName(order.sourceLocker, order.sourceLockerId, t)}
                      </span>
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      <span className="font-medium">
                        {lockerName(order.destinationLocker, order.destinationLockerId, t)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <MetaBadge meta={stageMeta(order)} />
                      {incident ? (
                        <Link
                          to={`/admin/drone-incidents/${incident.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 block text-[11px] font-medium text-red-700 hover:underline"
                        >
                          {incident.incidentCode} · {getIncidentReadableStatus(incident, t)}
                        </Link>
                      ) : isDropReported(order) ? (
                        <Link
                          to={incidentLink(order)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 block text-[11px] font-medium text-red-700 hover:underline"
                        >
                          {t("admin.droneOrders.list.handleDropIncident")}
                        </Link>
                      ) : null}
                      {ticketId != null && (
                        <Link
                          to={`/admin/drone-maintenance?reportId=${ticketId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 block text-[11px] font-medium text-amber-700 hover:underline"
                        >
                          {t("admin.orders.detail.relocation.viewTicket", { code: `RPT-${ticketId}` })}
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3">{order.droneCode ?? t("common.unassigned")}</td>
                    <td className="px-4 py-3">
                      {order.assignedByName ??
                        (order.assignedByUserId
                          ? t("admin.droneOrders.list.accepted")
                          : t("admin.droneOrders.list.notAccepted"))}
                    </td>
                    <td className="px-4 py-3">
                      <MetaBadge meta={orderPaymentStatusMeta(order.paymentStatus)} hideIcon />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatDateTime(order.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatDateTime(order.updatedAt)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
  hint,
  active,
  onClick,
}: {
  label: string;
  value: number | string;
  color: string;
  hint?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      title={hint}
      className={`rounded-xl border bg-card p-3 text-left shadow-sm transition-all hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active ? "border-primary ring-1 ring-primary" : "border-transparent"
      }`}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-bold ${color}`}>{value}</p>
    </button>
  );
}

export function DroneOrderDetailContent({ orderId }: { orderId: number }) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useGetDroneOrderQuery(orderId, {
    pollingInterval: DETAIL_POLL_MS,
  });
  const { data: incidentResp } = useGetDroneIncidentsQuery(undefined, {
    pollingInterval: DETAIL_POLL_MS,
  });
  const order = data?.data;
  const incidents = incidentResp?.data ?? [];
  // Một kết nối STOMP cho cả bản đồ và ô "Vị trí drone hiện tại".
  const flying = Boolean(order && hasLivePositionFeed(order));
  const live = useLivePosition(orderId, flying);
  // Đơn đang bay (đi hoặc về trạm) thì đường bay còn dài thêm: hỏi lại mỗi 5 giây.
  const flightTrackQuery = useGetDroneFlightTrackQuery(orderId, {
    pollingInterval: flying ? 5000 : 0,
  });
  const flightTrack = useMemo(() => flightTrackQuery.data?.data ?? [], [flightTrackQuery.data]);
  const flightPath = useMemo(
    () => flightTrack.map((p) => [p.latitude, p.longitude] as [number, number]),
    [flightTrack],
  );

  const latestIncident = useMemo(() => {
    if (!order) return null;
    return findDroneIncidentForOrder(incidents, order.orderId, order.orderCode);
  }, [incidents, order]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2" data-tour="drone-order-title">
            <Route className="h-4 w-4" />
            <h2 className="text-lg font-semibold">
              {t("admin.droneOrders.detail.title", { code: order?.orderCode ?? "" })}
            </h2>
            {order && <MetaBadge meta={stageMeta(order)} />}
      </div>

        {!order ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            {isLoading ? (
              <AppLoading size={96} />
            ) : isError ? (
              t("admin.droneOrders.detail.loadFailed")
            ) : null}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Banner hiển thị trạng thái sự cố rơi gần nhất */}
            {latestIncident ? (
              <div data-tour="drone-order-drop" className="rounded-xl border border-red-300/80 bg-gradient-to-r from-red-50 via-rose-50/70 to-amber-50/40 p-4 text-sm text-red-950 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600 border border-red-200 shadow-xs">
                      <TriangleAlert className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-red-950">{t("admin.droneOrders.page.dropIncident")}</span>
                        <span className="font-mono font-semibold text-red-800">{latestIncident.incidentCode}</span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getIncidentStatusBadgeClass(
                            latestIncident,
                          )}`}
                        >
                          {getIncidentReadableStatus(latestIncident, t)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        {latestIncident.reason || t("admin.droneOrders.page.dropIncidentDefaultReason")}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                        {latestIncident.recoveryTechnicianName && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-muted-foreground">{t("admin.droneOrders.page.searchTechnician")}</span>
                            <span className="font-medium text-slate-900">{latestIncident.recoveryTechnicianName}</span>
                            {latestIncident.recoveryTechnicianPhone && (
                              <span className="text-muted-foreground font-mono">({latestIncident.recoveryTechnicianPhone})</span>
                            )}
                          </span>
                        )}
                        {latestIncident.dropLatitude != null && latestIncident.dropLongitude != null && (
                          <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                            <MapPin className="h-3 w-3 text-red-500" />
                            {latestIncident.dropLatitude.toFixed(6)}, {latestIncident.dropLongitude.toFixed(6)}
                          </span>
                        )}
                        {latestIncident.updatedAt && (
                          <span className="text-muted-foreground">
                            {t("admin.droneOrders.page.updatedAt", { time: formatDateTime(latestIncident.updatedAt) })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Link
                    to={`/admin/drone-incidents/${latestIncident.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow hover:bg-red-700 transition-colors shrink-0"
                  >
                    <span>{t("admin.droneOrders.page.viewIncident")}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : isDropReported(order) ? (
              <div data-tour="drone-order-drop" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-700">
                <span className="flex items-center gap-2">
                  <TriangleAlert className="h-4 w-4 shrink-0" />
                  {t("admin.droneOrders.detail.dropReportedBanner")}
                </span>
                <Link
                  to={incidentLink(order)}
                  className="whitespace-nowrap font-medium underline-offset-2 hover:underline"
                >
                  {t("admin.droneOrders.detail.openIncident")}
                </Link>
              </div>
            ) : null}

            <IncidentBlockBanner order={order} />
            {!isDropReported(order) && !latestIncident && <FailurePanel order={order} />}
            <PickupPanel key={`pickup-${order.orderId}`} order={order} />
            <LoadingCheckPanel key={`loading-check-${order.orderId}`} order={order} />
            <p className="text-xs text-muted-foreground">
              {t("admin.droneOrders.detail.autoRefresh", { time: formatDateTime(order.updatedAt) })}
            </p>

            {order.status === "CANCELED" && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-700">
                {isDropReported(order) || latestIncident ? (
                  <span>
                    {t("admin.droneOrders.page.closedByDrop")}
                    {order.cancelNote ? ` · ${order.cancelNote}` : ""}
                    {order.staffNote ? ` · ${order.staffNote}` : ""}
                  </span>
                ) : (
                  <>
                    {isFlightFailure(order)
                      ? t("admin.droneOrders.detail.flightFailedBanner")
                      : t("admin.droneOrders.detail.canceled")}
                    {order.cancelReason
                      ? ` · ${
                          CANCEL_REASON_LABELS[order.cancelReason]
                            ? t(CANCEL_REASON_LABELS[order.cancelReason])
                            : t("admin.droneOrders.cancelReason.unknown", { code: order.cancelReason })
                        }`
                      : ""}
                    {order.cancelNote ? ` · ${order.cancelNote}` : ""}
                    {order.paymentStatus === "REFUND_PENDING"
                      ? ` · ${t("admin.droneOrders.detail.refundPending")}`
                      : order.paymentStatus === "REFUNDED"
                        ? ` · ${t("admin.droneOrders.detail.refunded")}`
                        : order.paymentStatus === "PAID"
                          ? ` · ${t("admin.droneOrders.detail.refundMissing")}`
                          : ""}
                  </>
                )}
              </div>
            )}

            {!isFlightEnded(order) && <RouteWeatherPanel orderId={order.orderId} />}

            <Section title={t("admin.droneOrders.section.map")} data-tour="drone-order-map">
              <DroneTrackingMap order={order} live={live} track={flightPath} />
            </Section>

            <Section title={t("admin.droneOrders.section.flightTrack")} data-tour="drone-order-track">
              <DroneFlightTrackPanel
                orderCode={order.orderCode ?? `#${order.orderId}`}
                points={flightTrack}
                isLoading={flightTrackQuery.isLoading}
                returnFlight={order.returnFlight}
                droneCode={order.droneCode ?? null}
              />
            </Section>

            <Section title={t("admin.droneOrders.section.flightLogs")} data-tour="drone-order-flight-logs">
              <OrderFlightLogsPanel orderId={order.orderId} inFlight={flying} />
            </Section>

            {!isFinished(order) && IN_FLIGHT_STAGES.has(order.deliveryStage ?? "") && (
              <LiveCameraPanel order={order} />
            )}

            {(order.parcelReturnPending || order.parcelReturnedAt) && !isDropReported(order) && !latestIncident && (
              <ParcelReturnPanel order={order} />
            )}

            <ReturnFlightPanel order={order} />

            {canCloseAsFailed(order) && <CloseAsFailedForm key={`${order.orderId}-${order.block?.reason ?? "manual"}`} order={order} />}

            <Section title={t("admin.droneOrders.section.route")} data-tour="drone-order-route">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <LockerBlock
                  label={t("admin.droneOrders.lockerBlock.source")}
                  point={order.sourceLocker}
                  fallbackId={order.sourceLockerId}
                  extras={[
                    order.sourceBoxNumber !== null && order.sourceBoxNumber !== undefined
                      ? t("admin.droneOrders.lockerBlock.parcelInDroneBox", { number: order.sourceBoxNumber })
                      : null,
                  ]}
                  times={[
                    {
                      label: t("admin.droneOrders.lockerBlock.sentAt"),
                      at: sentAt(order),
                      empty: t("admin.droneOrders.lockerBlock.notSent"),
                    },
                  ]}
                />
                <LockerBlock
                  label={t("admin.droneOrders.lockerBlock.destination")}
                  point={order.destinationLocker}
                  fallbackId={order.destinationLockerId}
                  extras={[
                    order.reservedBoxNumber !== null
                      ? t("admin.droneOrders.lockerBlock.reservedBox", { number: order.reservedBoxNumber })
                      : null,
                  ]}
                  times={[
                    {
                      label: t("admin.droneOrders.lockerBlock.arrivedAt"),
                      at: stageTimes(order).get("READY_FOR_PICKUP") ?? null,
                      empty: t("admin.droneOrders.lockerBlock.notArrived"),
                    },
                    {
                      label: t("admin.droneOrders.lockerBlock.codeSentAt"),
                      at: pickupCodeEvent(order)?.occurredAt ?? null,
                      empty: t("admin.droneOrders.lockerBlock.notSent"),
                    },
                    {
                      label: t("admin.droneOrders.lockerBlock.pickedUpAt"),
                      at: order.completedAt,
                      empty: t("admin.droneOrders.lockerBlock.notPickedUp"),
                    },
                  ]}
                />
              </div>
            </Section>

            <Section title={t("admin.droneOrders.section.progress")} data-tour="drone-order-progress">
              <DroneJourneyTimeline order={order} />
            </Section>

            <Section title={t("common.order")} data-tour="drone-order-info">
              <Grid>
                <LabelValue label={t("admin.droneOrders.columns.orderCode")} mono>{order.orderCode}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.orderStatus")}>
                  <MetaBadge meta={orderStatusMeta(order.status)} />
                </LabelValue>
                <LabelValue label={t("common.payment")}>
                  <MetaBadge meta={orderPaymentStatusMeta(order.paymentStatus)} />
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.droneFee")}>
                  {order.totalPrice !== null ? formatCurrency(order.totalPrice) : null}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.paymentMethod")}>
                  {order.paymentMethod ? (
                    <MetaBadge meta={paymentMethodMeta(order.paymentMethod)} />
                  ) : null}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.paymentReference")} mono>{order.paymentReference}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.transactionId")} mono>{order.paymentTransactionId}</LabelValue>
                <Time label={t("admin.droneOrders.fields.paidAt")} value={order.paidAt} />
                <LabelValue label={t("admin.droneOrders.fields.declaredWeight")}>{grams(order.parcelWeightGrams)}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.parcelCategory")}>
                  {order.parcelCategory
                    ? (PARCEL_CATEGORY_LABELS[order.parcelCategory]
                        ? t(PARCEL_CATEGORY_LABELS[order.parcelCategory])
                        : order.parcelCategory)
                    : null}
                  {order.fragile ? ` · ${t("admin.droneOrders.fields.fragile")}` : ""}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.parcelSize")}>{parcelSize(order)}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.declaredValue")}>
                  {order.declaredValue != null ? formatCurrency(order.declaredValue) : null}
                </LabelValue>
                {/* Lấy hàng tận nhà: khách không bỏ kiện vào ô gửi — giờ KTV nhận kiện ở khối "Lấy hàng tận nhà"
                    (test 2026-10-29 ghi "Người gửi chưa bỏ kiện"). */}
                {!order.pickup && (
                  <LabelValue label={t("admin.droneOrders.fields.droppedAt")}>
                    {order.parcelDroppedAt
                      ? formatDateTime(order.parcelDroppedAt)
                      : order.status === "AWAITING_DISPATCH" && order.deliveryStage === "AWAITING_DISPATCH"
                        ? t("admin.droneOrders.fields.notDropped")
                        : null}
                  </LabelValue>
                )}
                <LabelValue label={t("admin.droneOrders.fields.flightDistance")}>{routeDistance(order.routeDistanceMeters)}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.flightMode")}>
                  {order.fulfillmentMode === "DEMO"
                    ? t("admin.droneOrders.fields.modeDemo")
                    : order.fulfillmentMode === "STANDARD"
                      ? t("admin.droneOrders.fields.modeStandard")
                      : order.fulfillmentMode}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.parcelDescription")} className="col-span-2 sm:col-span-3">
                  {order.description}
                </LabelValue>
              </Grid>
            </Section>

            <Section title={t("admin.droneOrders.section.people")} data-tour="drone-order-people">
              <Grid>
                <LabelValue label={t("admin.droneOrders.fields.sender")}>{order.sender?.name ?? order.customerName}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.senderPhone")} mono>{order.sender?.phone ?? order.customerPhone}</LabelValue>
                <LabelValue label={t("common.email")}>{order.sender?.email}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.receiver")}>{order.receiverName}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.receiverPhone")} mono>{order.receiverPhone}</LabelValue>
                <LabelValue label={t("common.email")}>{order.receiverEmail}</LabelValue>
                <LabelValue label={t("admin.droneOrders.columns.dispatcher")}>
                  {order.assignedByName ??
                    (order.assignedByUserId
                      ? t("admin.droneOrders.list.accepted")
                      : t("admin.droneOrders.list.notAccepted"))}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.loader")}>
                  {order.loadedByName ??
                    (order.loadedByUserId
                      ? t("admin.droneOrders.fields.loaded")
                      : t("admin.droneOrders.fields.notLoaded"))}
                </LabelValue>
              </Grid>
            </Section>

            <Section title={t("admin.droneOrders.section.mission")} data-tour="drone-order-mission">
              <Grid>
                <LabelValue label={t("admin.droneOrders.fields.missionId")} mono>
                  {order.missionId !== null
                    ? `#${order.missionId}`
                    : t("admin.droneOrders.fields.notInitialized")}
                </LabelValue>
                <LabelValue label="Drone">{order.droneCode ?? t("common.unassigned")}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.missionStatus")}>
                  {order.missionStatus
                    ? (MISSION_STATUS_LABELS[order.missionStatus]
                        ? t(MISSION_STATUS_LABELS[order.missionStatus])
                        : order.missionStatus)
                    : t("admin.droneOrders.fields.notInitialized")}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.currentPosition")} className="col-span-2">
                  <DronePositionValue order={order} live={live} />
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.actualWeight")}>{grams(order.payloadWeightGrams)}</LabelValue>
                {order.weightSurcharge ? (
                  <LabelValue label={t("admin.droneOrders.fields.weightSurcharge")}>
                    {formatCurrency(order.weightSurcharge)}
                    {order.amountDue
                      ? ` · ${t("admin.droneOrders.fields.surchargeUnpaid")}`
                      : ` · ${t("admin.droneOrders.fields.surchargePaid")}`}
                  </LabelValue>
                ) : null}
                <LabelValue label={t("admin.droneOrders.fields.sealCode")} mono>{order.sealCode}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.parcelMatched")}>{checklist(order.parcelMatched, t)}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.payloadSecured")}>{checklist(order.payloadSecured, t)}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.compartmentLocked")}>
                  {checklist(order.compartmentLocked, t)}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.loadingNote")}>{order.loadingNote}</LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.batteryAtLaunch")}>
                  {order.batteryPercentAtLaunch != null ? `${order.batteryPercentAtLaunch} %` : null}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.landedAt")}>
                  {order.landedAt ? formatDateTime(order.landedAt) : null}
                </LabelValue>
                <LabelValue label={t("admin.droneOrders.fields.depositedAt")}>
                  {order.depositedAt ? formatDateTime(order.depositedAt) : null}
                  {order.depositedAt
                    ? ` · ${order.depositedByName ?? t("admin.droneOrders.fields.autoConfirmed")}`
                    : ""}
                </LabelValue>
                {order.missionEndedAt ? (
                  <LabelValue label={t("admin.droneOrders.fields.missionEndedAt")}>
                    {formatDateTime(order.missionEndedAt)}
                    {order.failedStage
                      ? ` · ${t("admin.droneOrders.fields.failedAtStage", {
                          stage: deliveryStageMeta(order.failedStage).label,
                        })}`
                      : ""}
                  </LabelValue>
                ) : null}
              </Grid>
            </Section>

            <Section title={t("admin.droneOrders.section.journeyLog")} data-tour="drone-order-log">
              {order.journeyEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("admin.droneOrders.log.empty")}</p>
              ) : (
                <ol className="space-y-3">
                  {order.journeyEvents.map((event, index) => {
                    // F1-G21 — ghi chú nói rõ việc gì đã xảy ra nên làm tiêu đề; nhãn chặng xuống dòng dưới.
                    // Mốc không có ghi chú thì nhãn chặng vẫn là tiêu đề.
                    const stageLabel = journeyTitle(event, t);
                    const note = event.note ? localizeServerNote(event.note) : "";
                    // F1-G22 — việc do drone làm (bay, thả hàng, bay về) có icon drone; mốc khác dùng icon của chặng.
                    const byDrone = isDroneLogEntry(event.fromStage, event.toStage, event.locationSource);
                    const EventIcon = byDrone ? DroneIcon : journeyIcon(event);
                    return (
                    <li
                      key={event.id}
                      className="flex gap-3 border-l-2 border-border pl-3"
                    >
                      <span
                        data-testid={byDrone ? "journey-log-drone-icon" : undefined}
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                          byDrone ? "bg-amber-500/15 text-amber-700" : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        <EventIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">
                          {note || stageLabel}
                          {index === 0 && (
                            <span className="ml-2 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              {t("admin.droneOrders.log.latest")}
                            </span>
                          )}
                        </p>
                        {note && (
                          <p className="text-xs text-muted-foreground">{stageLabel}</p>
                        )}
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {formatDateTime(event.occurredAt)} ·{" "}
                          {event.actorName ??
                            (event.actorUserId ? t("admin.droneOrders.log.staff") : t("common.system"))}
                        </p>
                        <HistoryLocation
                          latitude={event.latitude}
                          longitude={event.longitude}
                          source={event.locationSource}
                        />
                      </div>
                    </li>
                    );
                  })}
                </ol>
              )}
            </Section>
          </div>
        )}
    </div>
  );
}

/** `data-tour` = neo hướng dẫn trên màn hình (data-tour) của khối. */
function Section({ title, children, "data-tour": tour }: { title: string; children: React.ReactNode; "data-tour"?: string }) {
  return (
    <section className="space-y-3" data-tour={tour}>
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>;
}

function Time({ label, value }: { label: string; value: string | null }) {
  return (
    <LabelValue label={label} mono>
      {value ? formatDateTime(value) : null}
    </LabelValue>
  );
}

function LockerBlock({
  label,
  point,
  fallbackId,
  extras = [],
  times = [],
}: {
  label: string;
  point: DroneLockerPoint | null;
  fallbackId: number | null;
  extras?: (string | null)[];
  times?: { label: string; at: string | Date | null; empty: string }[];
}) {
  const { t } = useTranslation();
  const { openMap, dialog: mapDialog } = useMapPointDialog();
  // Có toạ độ thì ghim đúng chỗ; không thì bản đồ tự tra theo địa chỉ.
  const title = lockerName(point, fallbackId, t);
  const mapPoint: MapPoint | null =
    point?.latitude != null && point?.longitude != null
      ? { lat: point.latitude, lng: point.longitude, title }
      : point?.address
        ? { address: point.address, title }
        : null;

  return (
    <div className="rounded-lg border p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold">{title}</p>
      {point?.address && <p className="text-xs text-muted-foreground">{point.address}</p>}
      {point?.latitude != null && point?.longitude != null && (
        <p className="mt-1 text-xs">
          <Coordinates lat={point.latitude} lng={point.longitude} />
        </p>
      )}
      {extras
        .filter((extra): extra is string => Boolean(extra))
        .map((extra) => (
          <p key={extra} className="mt-1 text-xs font-medium text-sky-700">
            {extra}
          </p>
        ))}
      {times.map((time) => (
        <p key={time.label} className="mt-1 text-xs">
          <span className="text-muted-foreground">{time.label}: </span>
          <span className="font-mono font-semibold">
            {time.at ? formatDateTime(time.at) : time.empty}
          </span>
        </p>
      ))}
      {mapPoint && (
        <button
          type="button"
          onClick={() => openMap(mapPoint)}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <MapPin className="h-3.5 w-3.5" />
          {t("admin.droneOrders.lockerBlock.viewOnMap")}
        </button>
      )}
      {mapDialog}
    </div>
  );
}

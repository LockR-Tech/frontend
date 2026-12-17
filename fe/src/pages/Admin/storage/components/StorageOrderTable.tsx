import { createColumnHelper } from "@tanstack/react-table";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Bot,
  HandHelping,
  MapPin,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  UserRoundCog,
  Warehouse,
} from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "~/components/shared/data-table";
import { Button } from "~/components/ui/button";
import { MetaBadge, orderTypeMeta } from "~/components/shared/reporting";
import { formatDateTime } from "~/lib/datetime";
import { EMPTY_VALUE } from "~/lib/report-format";
import { cn } from "~/lib/utils";
import {
  useConfirmStorageReceiptMutation,
  useTransferIncidentToStorageMutation,
} from "~/stores/apis/admin/droneIncidents";
import type { AdminOrder } from "~/types/admin/reporting";
import type { LockerReportResponse } from "~/stores/apis/admin/lockerOps";
import { isDropAtHub, storageStageOf, storedAtOf, storedDurationLabel, storedHours } from "../storage-utils";
import { StorageMoneySummary } from "./StorageMoneySummary";
import { StorageStageBadge } from "./StorageStageBadge";

/** `RESOLUTION_IN_PROGRESS` → khoá nhãn trạng thái sự cố dùng chung với trang sự cố rơi kiện. */
function incidentStatusKey(status: string): string {
  const camel = status.toLowerCase().replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return `admin.droneIncidents.status.${camel}`;
}

interface StorageOrderTableProps {
  orders: AdminOrder[];
  isLoading: boolean;
  page: number;
  pageSize: number;
  totalPages: number;
  totalElements: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onHandOver: (order: AdminOrder) => void;
  onReceive: (order: AdminOrder) => void;
  /** Phiếu "mang đồ quá hạn về kho" đang mở theo mã đơn. */
  retrievalTickets: Map<number, LockerReportResponse>;
  onReassign: (ticket: LockerReportResponse) => void;
  onIncidentUpdated?: () => void;
}

/** Từ mốc này hiện màu cảnh báo / màu đỏ cho thời gian nằm kho. */
const WARN_DAYS = 3;
const ALERT_DAYS = 7;

/**
 * 5 cột gộp (đơn + tủ gốc, khách gửi → người nhận, lưu kho, tiền: đơn + quá hạn − đã trả, trao trả) để vừa màn hình laptop
 * mà không phải kéo ngang; chữ dài thì xuống dòng thay vì đẩy bảng rộng ra.
 */
export function StorageOrderTable({
  orders,
  isLoading,
  page,
  pageSize,
  totalPages,
  totalElements,
  onPageChange,
  onPageSizeChange,
  onHandOver,
  onReceive,
  retrievalTickets,
  onReassign,
  onIncidentUpdated,
}: StorageOrderTableProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [confirmStorageReceipt, storageReceiptState] = useConfirmStorageReceiptMutation();
  const [transferToStorage, transferStorageState] = useTransferIncidentToStorageMutation();
  const columnHelper = createColumnHelper<AdminOrder>();
  const now = Date.now();

  const handleConfirmStorageReceipt = async (incidentId: number) => {
    try {
      await confirmStorageReceipt({ id: incidentId }).unwrap();
      toast.success(t("admin.storage.drop.storageConfirmedToast"));
      onIncidentUpdated?.();
    } catch (error) {
      const msg = (error as { data?: { message?: string } })?.data?.message;
      toast.error(msg || t("admin.droneIncidents.detailPage.toast.actionFailed"));
    }
  };

  const handleTransferToStorage = async (incidentId: number) => {
    try {
      await transferToStorage({ id: incidentId }).unwrap();
      toast.success(t("admin.storage.drop.transferredToast"));
      onIncidentUpdated?.();
    } catch (error) {
      const msg = (error as { data?: { message?: string } })?.data?.message;
      toast.error(msg || t("admin.droneIncidents.detailPage.toast.actionFailed"));
    }
  };

  const columns = [
    columnHelper.accessor("orderCode", {
      header: t("common.order"),
      cell: ({ row }) => {
        const order = row.original;
        const locker = order.locker ?? order.destinationLocker;
        return (
          <div className="min-w-[150px] max-w-[220px] space-y-1">
            <p className="break-all font-mono text-sm font-semibold text-foreground">
              {order.orderCode ?? t("admin.orders.noCode")}
            </p>
            <MetaBadge meta={orderTypeMeta(order.type)} hideIcon />
            <p className="flex items-start gap-1 text-[11px] text-muted-foreground">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="line-clamp-2">
                {locker?.name || locker?.code || t("admin.orders.lookup.lockerName")}
                {order.store?.name ? ` · ${order.store.name}` : ""}
              </span>
            </p>
          </div>
        );
      },
    }),

    columnHelper.accessor("customer", {
      header: t("admin.storage.table.people"),
      cell: ({ row }) => {
        const { customer, receiver } = row.original;
        const receiverName = receiver?.name || receiver?.accountFullName;
        const receiverPhone = receiver?.phone || receiver?.accountPhoneNumber;
        return (
          <div className="min-w-[160px] max-w-[240px] space-y-1.5">
            <div>
              <p className="line-clamp-1 text-sm font-medium text-foreground">
                {customer?.fullName || t("admin.orders.lookup.customerName")}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {customer?.phoneNumber || EMPTY_VALUE}
              </p>
            </div>
            <div className="flex items-start gap-1">
              <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
              {receiverName || receiverPhone ? (
                <div className="min-w-0">
                  <p className="line-clamp-1 text-xs text-foreground">{receiverName || EMPTY_VALUE}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{receiverPhone || EMPTY_VALUE}</p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("admin.storage.handOver.selfPickup")}</p>
              )}
            </div>
          </div>
        );
      },
    }),

    columnHelper.display({
      id: "storage",
      header: t("admin.storage.table.storage"),
      cell: ({ row }) => {
        const order = row.original;
        const storage = order.storage;
        const byStaff = storage?.movedByUserId != null;
        const hours = storedHours(order, now);
        const days = hours === null ? 0 : hours / 24;
        const drop = isDropAtHub(order) ? order.dropIncident : null;
        const durationTone =
          days >= ALERT_DAYS
            ? "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-400"
            : days >= WARN_DAYS
              ? "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400"
              : "border-border bg-secondary text-foreground";
        if (drop) {
          const atKiosk = drop.recoveryBoxNumber != null;
          return (
            <div className="min-w-[170px] space-y-1">
              <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
                <ShieldAlert className="h-3 w-3 shrink-0" />
                {atKiosk ? t("admin.storage.drop.badgeAtKiosk") : t("admin.storage.drop.badgeAtWarehouse")}
              </span>
              {hours !== null && (
                <span
                  className={cn(
                    "ml-1 inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold",
                    durationTone,
                  )}
                >
                  {storedDurationLabel(hours, t)}
                </span>
              )}
              <p className="text-[11px] text-foreground">
                {t("admin.storage.drop.atHubShort", { time: formatDateTime(storedAtOf(order)) })}
              </p>
              {drop.returnedToHubByName && (
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <UserRound className="h-3 w-3 shrink-0" />
                  <span className="line-clamp-1">
                    {t("admin.storage.drop.returnedBy", { name: drop.returnedToHubByName })}
                  </span>
                </p>
              )}
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Warehouse className="h-3 w-3 shrink-0" />
                <span className="line-clamp-1">
                  {drop.hubName
                    ? t(atKiosk ? "admin.storage.drop.kiosk" : "admin.storage.drop.warehouse", {
                        name: drop.hubName,
                      })
                    : t("admin.storage.drop.warehouseDefault")}
                </span>
              </p>
              {drop.recoveryBoxNumber != null && (
                <p className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300">
                  {t("admin.storage.drop.boxAndPin", {
                    box: drop.recoveryBoxNumber,
                    pin: drop.recoveryBoxPin ?? EMPTY_VALUE,
                  })}
                </p>
              )}
              <p
                className={cn(
                  "text-[11px] font-medium",
                  drop.recoveryStorageConfirmedAt
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400",
                )}
              >
                {drop.recoveryStorageConfirmedAt
                  ? t("admin.storage.drop.storageConfirmed")
                  : t("admin.storage.drop.storagePending")}
              </p>
            </div>
          );
        }
        return (
          <div className="min-w-[170px] space-y-1">
            <StorageStageBadge order={order} />
            {hours !== null && (
              <span
                className={cn("inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold", durationTone)}
              >
                {storedDurationLabel(hours, t)}
              </span>
            )}
            <p className="text-[11px] text-foreground">
              {t("admin.storage.table.storedAtShort", { time: formatDateTime(storedAtOf(order)) })}
            </p>
            {storage && (
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {byStaff ? <UserRound className="h-3 w-3 shrink-0" /> : <Bot className="h-3 w-3 shrink-0" />}
                <span className="line-clamp-1">
                  {byStaff
                    ? t("admin.storage.table.movedByStaff", {
                        name: storage.movedByName || `#${storage.movedByUserId}`,
                      })
                    : t("admin.storage.table.movedBySystem")}
                </span>
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              {t("admin.storage.table.deadlineShort", { time: formatDateTime(order.pickupDeadline) })}
            </p>
          </div>
        );
      },
    }),

    columnHelper.accessor("paymentStatus", {
      header: t("admin.storage.table.payment"),
      cell: ({ row }) => {
        const order = row.original;
        const drop = isDropAtHub(order) ? order.dropIncident : null;
        if (!drop) return <StorageMoneySummary order={order} />;
        return (
          <div className="min-w-[150px] max-w-[200px] space-y-1">
            {drop.status && (
              <p className="text-xs font-medium text-foreground">
                {t("admin.storage.drop.incidentStatus", {
                  status: t(incidentStatusKey(drop.status), { defaultValue: drop.status }),
                })}
              </p>
            )}
            {drop.incidentCode && (
              <p className="break-all font-mono text-[11px] text-muted-foreground">
                {t("admin.storage.drop.incident", { code: drop.incidentCode })}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">{t("admin.storage.drop.settledByIncident")}</p>
          </div>
        );
      },
    }),

    columnHelper.display({
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => {
        const order = row.original;
        const drop = isDropAtHub(order) ? order.dropIncident : null;
        if (drop) {
          return (
            <div className="flex flex-col items-start gap-1.5">
              {!drop.recoveryStorageConfirmedAt ? (
                <Button
                  size="sm"
                  className="gap-1.5 whitespace-nowrap bg-amber-600 hover:bg-amber-700 text-white"
                  disabled={storageReceiptState.isLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleConfirmStorageReceipt(drop.id);
                  }}
                >
                  <ShieldCheck className="h-4 w-4" />
                  {t("admin.storage.drop.confirmStorage")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 whitespace-nowrap border-teal-300 text-teal-900 hover:bg-teal-50 dark:text-teal-200"
                  disabled={transferStorageState.isLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleTransferToStorage(drop.id);
                  }}
                >
                  <PackageCheck className="h-4 w-4" />
                  {t("admin.storage.drop.transferToStorage")}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5 whitespace-nowrap"
                title={t("admin.storage.drop.openIncidentTitle", { code: drop.incidentCode ?? `#${drop.id}` })}
                onClick={(event) => {
                  event.stopPropagation();
                  navigate(`/admin/drone-incidents/${drop.id}`);
                }}
                data-tour={row.index === 0 ? "storage-first-incident" : undefined}
              >
                <ShieldAlert className="h-4 w-4" />
                {t("admin.storage.drop.openIncident")}
              </Button>
            </div>
          );
        }
        const stage = storageStageOf(order);
        if (stage === "AWAITING_RETRIEVAL") {
          const ticket = retrievalTickets.get(order.id);
          if (!ticket) {
            return (
              <p className="max-w-[170px] text-[11px] text-muted-foreground">
                {order.storage?.retrievalTicketId
                  ? t("admin.storage.table.waitingTechnicianTicket", { id: order.storage.retrievalTicketId })
                  : t("admin.storage.table.waitingTechnician")}
              </p>
            );
          }
          return (
            <div className="max-w-[200px] space-y-1.5" data-tour={row.index === 0 ? "storage-first-ticket" : undefined}>
              <p className="text-[11px] text-foreground">
                {t("admin.storage.table.ticketTechnician", {
                  id: ticket.id,
                  name: ticket.assignedToTechnicianName || t("admin.storage.table.ticketUnassigned"),
                })}
              </p>
              {ticket.slaDueAt && (
                <p className="text-[11px] text-muted-foreground">
                  {t("admin.storage.table.ticketDue", { time: formatDateTime(ticket.slaDueAt) })}
                </p>
              )}
              {ticket.transferRequestedAt && (
                <p className="rounded-md bg-amber-500/10 px-2 py-1 text-[11px] text-amber-800 dark:text-amber-300">
                  {t("admin.storage.table.transferRequested", { reason: ticket.transferReason ?? "" })}
                </p>
              )}
              <Button
                size="sm"
                variant={ticket.transferRequestedAt ? "default" : "outline"}
                className="gap-1.5 whitespace-nowrap"
                onClick={() => onReassign(ticket)}
              >
                <UserRoundCog className="h-4 w-4" />
                {t("admin.storage.table.reassign")}
              </Button>
            </div>
          );
        }
        if (stage === "IN_TRANSIT" || stage === "DELIVERED") {
          return (
            <Button
              size="sm"
              className="gap-1.5 whitespace-nowrap"
              onClick={() => onReceive(order)}
              data-tour={row.index === 0 ? "storage-first-receive" : undefined}
            >
              <PackageCheck className="h-4 w-4" />
              {t("admin.storage.table.receive")}
            </Button>
          );
        }
        return (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 whitespace-nowrap"
            onClick={() => onHandOver(order)}
            data-tour={row.index === 0 ? "storage-first-handover" : undefined}
          >
            <HandHelping className="h-4 w-4" />
            {t("admin.storage.table.handOver")}
          </Button>
        );
      },
    }),
  ];

  return (
    <DataTable
      columns={columns}
      data={orders}
      isLoading={isLoading}
      emptyMessage={t("admin.storage.table.empty")}
      onRowClick={(order) => navigate(`/admin/orders/${order.id}`)}
      serverPagination={{
        pageIndex: page,
        pageSize,
        pageCount: totalPages,
        totalRows: totalElements,
        onPageChange,
        onPageSizeChange,
      }}
    />
  );
}

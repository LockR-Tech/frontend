import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { createColumnHelper } from "@tanstack/react-table";
import { Calendar } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { DataTable } from "~/components/shared/data-table";
import {
  MetaBadge,
  ReportErrorState,
  orderTypeMeta,
  paymentMethodMeta,
} from "~/components/shared/reporting";
import { useGetRevenueEntriesQuery } from "~/stores/apis/admin/revenue";
import { formatDate, formatTime } from "~/lib/datetime";
import { EMPTY_VALUE, formatCurrency, formatNumber } from "~/lib/report-format";
import type { RevenueEntry, RevenueEntryKind } from "~/types/admin/reporting";

export interface RevenueEntriesTarget {
  kind: RevenueEntryKind;
  label: string;
  range: { from: string; to: string };
  /** Chỉ các khoản của một loại dịch vụ (SEND, RENTAL, DRONE_DELIVERY, STORAGE; còn lại gộp OTHER). */
  serviceType?: string;
}

const SERVICE_TYPES = ["SEND", "RENTAL", "DRONE_DELIVERY", "STORAGE"];

/** Cùng cách gom loại dịch vụ với báo cáo doanh thu của backend. */
function serviceTypeOf(entry: RevenueEntry): string {
  if (!entry.orderType) return "UNKNOWN";
  const type = entry.orderType.toUpperCase();
  return SERVICE_TYPES.includes(type) ? type : "OTHER";
}

const entryColumn = createColumnHelper<RevenueEntry>();

function orderPath(entry: RevenueEntry) {
  return entry.orderType === "DRONE_DELIVERY" ? `/admin/drone-orders/${entry.orderId}` : `/admin/orders/${entry.orderId}`;
}

/** Đúng các khoản thu/hoàn đã cộng vào số trên thẻ doanh thu, nên tổng trong hộp luôn khớp thẻ. */
export function RevenueEntriesModal({
  target,
  onClose,
}: {
  target: RevenueEntriesTarget | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => {
    setPage(0);
  }, [target]);

  const { data, isLoading, error, refetch } = useGetRevenueEntriesQuery(
    target ? { ...target.range, kind: target.kind } : { from: "", to: "", kind: "PAYMENTS" },
    { skip: !target },
  );
  const result = data?.data;
  const serviceType = target?.serviceType;
  const entries = useMemo(
    () => (result?.entries ?? []).filter((entry) => !serviceType || serviceTypeOf(entry) === serviceType),
    [result, serviceType],
  );
  const total = serviceType ? entries.reduce((sum, entry) => sum + entry.amount, 0) : result?.total;
  const orderCount = serviceType ? new Set(entries.map((entry) => entry.orderId)).size : result?.orderCount;

  const columns = [
    entryColumn.accessor("orderCode", {
      header: t("common.order"),
      cell: ({ row }) =>
        row.original.orderId ? (
          <Link
            to={orderPath(row.original)}
            onClick={onClose}
            className="font-mono text-xs font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400"
          >
            {row.original.orderCode ?? `#${row.original.orderId}`}
          </Link>
        ) : (
          EMPTY_VALUE
        ),
    }),
    entryColumn.accessor("customerName", {
      header: t("common.customer"),
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[155px]">
          <p className="truncate text-xs font-medium">{row.original.customerName ?? EMPTY_VALUE}</p>
          <p className="font-mono text-[10px] text-muted-foreground truncate">{row.original.customerPhone ?? EMPTY_VALUE}</p>
        </div>
      ),
    }),
    entryColumn.accessor("orderType", {
      header: t("admin.orders.fields.kind"),
      cell: ({ row }) =>
        row.original.orderType ? <MetaBadge meta={orderTypeMeta(row.original.orderType)} hideIcon /> : EMPTY_VALUE,
    }),
    entryColumn.accessor("method", {
      header: t("admin.payments.method"),
      cell: ({ row }) =>
        row.original.method ? <MetaBadge meta={paymentMethodMeta(row.original.method)} hideIcon /> : EMPTY_VALUE,
    }),
    entryColumn.accessor("amount", {
      header: t("admin.payments.amount"),
      cell: ({ row }) => (
        <span className={`text-xs font-semibold ${row.original.kind === "REFUNDS" ? "text-rose-600" : "text-emerald-600"}`}>
          {formatCurrency(row.original.amount)}
        </span>
      ),
    }),
    entryColumn.accessor("at", {
      header: t("common.time"),
      cell: ({ row }) => (
        <div className="font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
          <p className="text-foreground">{formatDate(row.original.at)}</p>
          <p className="text-[10px]">{formatTime(row.original.at)}</p>
        </div>
      ),
    }),
  ];

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex flex-col gap-0 p-0 sm:max-w-6xl w-[95vw] max-h-[90vh] overflow-hidden">
        <DialogHeader className="shrink-0 space-y-1 border-b px-5 py-3.5 pr-12 bg-card" data-tour="revenue-entries-header">
          <DialogTitle className="text-base font-bold sm:text-lg">{target?.label}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {t("admin.revenue.entries.summary", {
                total: formatCurrency(total),
                entries: formatNumber(entries.length),
                orders: formatNumber(orderCount),
              })}
            </span>
            {target && (
              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-[11px]">
                <Calendar className="h-3 w-3" />
                {target.range.from} → {target.range.to}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 min-h-0 space-y-2.5 overflow-y-auto px-5 py-3" data-tour="revenue-entries-table">
          {error && <ReportErrorState error={error} onRetry={refetch} />}
          {serviceType && target?.kind !== "REFUNDS" && (
            <p className="text-[11px] text-muted-foreground">{t("admin.revenue.entries.overtimeIncluded")}</p>
          )}
          <DataTable
            columns={columns as never}
            data={entries.slice(page * pageSize, (page + 1) * pageSize)}
            isLoading={isLoading}
            emptyMessage={t("admin.revenue.ordersModal.empty")}
            serverPagination={{
              pageIndex: page,
              pageSize,
              pageCount: Math.max(1, Math.ceil(entries.length / pageSize)),
              totalRows: entries.length,
              onPageChange: setPage,
              onPageSizeChange: (size) => {
                setPageSize(size);
                setPage(0);
              },
            }}
          />
        </div>
        <DialogFooter className="shrink-0 border-t px-5 py-3 bg-card flex items-center justify-end">
          <Button type="button" size="sm" onClick={onClose} className="text-xs">
            {t("button.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

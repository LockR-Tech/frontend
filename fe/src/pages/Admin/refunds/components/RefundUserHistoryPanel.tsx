import { useCallback, useEffect, useMemo, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Eye, Search, User } from "lucide-react";
import { DataTable } from "~/components/shared/data-table";
import {
  DateRangeFilter,
  MetaBadge,
  ReportErrorState,
  refundStatusMeta,
} from "~/components/shared/reporting";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { useGetAdminRefundsAllQuery } from "~/stores/apis/admin/payments";
import { formatDateTime } from "~/lib/datetime";
import {
  filterRefundUserSummaries,
  groupRefundsByUser,
  type RefundUserSummary,
} from "~/lib/refund-history";
import { EMPTY_VALUE, formatCurrency, formatNumber } from "~/lib/report-format";
import type { AdminRefund } from "~/types/admin/reporting";
import {
  RefundOrderLink,
  RefundPaymentButton,
  RefundUserLink,
} from "./RefundEntityLinks";

const columnHelper = createColumnHelper<RefundUserSummary>();

const STATUS_TABS = [
  { key: "ALL", labelKey: "common.all" },
  { key: "COMPLETED", labelKey: "admin.payments.refund.status.completed" },
  { key: "PENDING", labelKey: "admin.payments.review.pending" },
  { key: "REJECTED", labelKey: "admin.payments.review.rejected" },
] as const;

interface RefundUserHistoryPanelProps {
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  onSelectUser: (summary: RefundUserSummary) => void;
  onOpenRefundDetail: (refund: AdminRefund) => void;
  onOpenPayment: (paymentId: number) => void;
}

export function RefundUserHistoryPanel({
  statusFilter,
  onStatusFilterChange,
  onSelectUser,
  onOpenRefundDetail,
  onOpenPayment,
}: RefundUserHistoryPanelProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);

  const queryArgs = useMemo(
    () => ({
      ...(statusFilter !== "ALL" ? { status: [statusFilter] } : {}),
      ...(range.from ? { from: range.from } : {}),
      ...(range.to ? { to: range.to } : {}),
    }),
    [statusFilter, range],
  );

  const { data, isLoading, isFetching, error, refetch } = useGetAdminRefundsAllQuery(queryArgs, {
    pollingInterval: 5000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });

  const groupedUsers = useMemo(() => groupRefundsByUser(data ?? []), [data]);
  const filteredUsers = useMemo(
    () => filterRefundUserSummaries(groupedUsers, search),
    [groupedUsers, search],
  );

  useEffect(() => {
    setPage(0);
  }, [statusFilter, range.from, range.to, search]);

  const handleRangeChange = useCallback((next: { from: string; to: string }) => {
    setRange(next);
  }, []);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedUsers = useMemo(
    () => filteredUsers.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [filteredUsers, safePage, pageSize],
  );

  const columns = [
    columnHelper.accessor("customer", {
      header: t("common.customer"),
      cell: ({ row }) => {
        const summary = row.original;
        return (
          <div className="flex items-center gap-2.5 min-w-[180px]">
            <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <User className="h-4 w-4" />
            </div>
            <RefundUserLink
              userId={summary.userId}
              fullName={summary.customer?.fullName}

              deleted={summary.customer?.deleted}
              phoneNumber={summary.customer?.phoneNumber}
              email={summary.customer?.email}
              showId
            />
          </div>
        );
      },
    }),
    columnHelper.accessor("totalCount", {
      header: t("admin.refunds.page.historyUsers.columns.count"),
      cell: ({ row }) => {
        const s = row.original;
        return (
          <button
            type="button"
            onClick={() => onSelectUser(s)}
            className="text-left space-y-1 group cursor-pointer"
          >
            <div className="inline-flex items-center gap-1.5">
              <Badge
                variant="secondary"
                className="font-mono font-bold group-hover:bg-primary group-hover:text-primary-foreground transition-colors"
              >
                {t("admin.refunds.page.historyUsers.timesCount", {
                  count: s.totalCount,
                })}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-1 text-[10px]">
              {s.completedCount > 0 && (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  {t("admin.refunds.page.historyUsers.completedShort", {
                    count: s.completedCount,
                  })}
                </span>
              )}
              {s.pendingCount > 0 && (
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  · {t("admin.refunds.page.historyUsers.pendingShort", { count: s.pendingCount })}
                </span>
              )}
              {s.rejectedCount > 0 && (
                <span className="text-rose-600 dark:text-rose-400 font-medium">
                  · {t("admin.refunds.page.historyUsers.rejectedShort", { count: s.rejectedCount })}
                </span>
              )}
            </div>
          </button>
        );
      },
    }),
    columnHelper.accessor("completedAmount", {
      header: t("admin.refunds.page.historyUsers.columns.refundedTotal"),
      cell: ({ row }) => {
        const s = row.original;
        return (
          <div className="space-y-0.5 font-mono">
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(s.completedAmount)}
            </p>
            {s.pendingAmount > 0 && (
              <p className="text-[11px] text-amber-600">
                {t("admin.refunds.page.historyUsers.pendingAmountNote", {
                  amount: formatCurrency(s.pendingAmount),
                })}
              </p>
            )}
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "latestRef",
      header: t("admin.refunds.page.historyUsers.columns.latestRef"),
      cell: ({ row }) => {
        const r = row.original.latestRefund;
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenRefundDetail(r)}
                className="font-mono text-xs font-bold text-primary hover:underline cursor-pointer"
                title={t("admin.refunds.page.table.viewTicketDetail")}
              >
                #{r.id}
              </button>
              <MetaBadge meta={refundStatusMeta(r.status)} hideIcon />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <RefundOrderLink orderId={r.orderId} order={r.order} />
              <RefundPaymentButton
                paymentId={r.paymentId}
                referenceId={r.paymentReferenceId}
                onOpenPayment={onOpenPayment}
              />
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor("latestRequestedAt", {
      header: t("admin.refunds.page.historyUsers.columns.latestAt"),
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
          {row.original.latestRequestedAt
            ? formatDateTime(row.original.latestRequestedAt)
            : EMPTY_VALUE}
        </span>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: () => (
        <span className="text-right block">{t("admin.payments.actionsHeader")}</span>
      ),
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1.5 cursor-pointer"
            onClick={() => onSelectUser(row.original)}
          >
            <Eye className="h-3.5 w-3.5 text-primary" />
            {t("admin.refunds.page.historyUsers.viewHistory")}
          </Button>
        </div>
      ),
    }),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("admin.refunds.page.historyUsers.searchPlaceholder")}
              className="h-8 pl-8 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onStatusFilterChange(tab.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        <DateRangeFilter value={range} onChange={handleRangeChange} allowEmpty />
      </div>

      <p className="text-[11px] text-muted-foreground">
        {isFetching
          ? t("common.loadingEllipsis")
          : t("admin.refunds.page.historyUsers.summaryCount", {
              users: formatNumber(filteredUsers.length),
              tickets: formatNumber((data ?? []).length),
            })}
      </p>

      {error && <ReportErrorState error={error} onRetry={refetch} />}

      <DataTable
        columns={columns}
        data={pagedUsers}
        isLoading={isLoading}
        emptyMessage={t("admin.refunds.page.historyUsers.empty")}
        serverPagination={{
          pageIndex: safePage,
          pageSize,
          pageCount: totalPages,
          totalRows: filteredUsers.length,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(0);
          },
        }}
      />
    </div>
  );
}

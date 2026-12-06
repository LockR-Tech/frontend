import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Clock,
  Eye,
  History,
  Mail,
  Phone,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Skeleton } from "~/components/ui/skeleton";
import { MetaBadge, ReportErrorState, refundStatusMeta } from "~/components/shared/reporting";
import { useGetAdminRefundsQuery } from "~/stores/apis/admin/payments";
import { formatDateTime } from "~/lib/datetime";
import {
  cleanReason,
  cleanTransferRef,
  formatRefundPercent,
  getRefundRateInfo,
  type RefundUserSummary,
} from "~/lib/refund-history";
import { EMPTY_VALUE, formatCurrency, formatNumber } from "~/lib/report-format";
import type { AdminRefund } from "~/types/admin/reporting";
import {
  CopyableCode,
  RefundIncidentLink,
  RefundOrderLink,
  RefundPaymentButton,
  UserProfilePill,
} from "./RefundEntityLinks";

interface UserRefundHistoryModalProps {
  summary: RefundUserSummary | null;
  open: boolean;
  onClose: () => void;
  onOpenRefundDetail: (refund: AdminRefund) => void;
  onOpenPayment: (paymentId: number) => void;
}

const MODAL_STATUS_TABS = [
  { key: "ALL", labelKey: "common.all" },
  { key: "COMPLETED", labelKey: "admin.payments.refund.status.completed" },
  { key: "PENDING", labelKey: "admin.payments.review.pending" },
  { key: "REJECTED", labelKey: "admin.payments.review.rejected" },
] as const;

export function UserRefundHistoryModal({
  summary,
  open,
  onClose,
  onOpenRefundDetail,
  onOpenPayment,
}: UserRefundHistoryModalProps) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  useEffect(() => {
    setPage(0);
    setStatusFilter("ALL");
  }, [summary?.key, open]);

  const hasUserId = summary?.userId != null;
  const { data, isLoading, isFetching, error, refetch } = useGetAdminRefundsQuery(
    {
      userId: summary?.userId ?? undefined,
      page,
      size: 10,
      sort: "requestedAt,desc",
      ...(statusFilter !== "ALL" ? { status: [statusFilter] } : {}),
    },
    { skip: !open || !hasUserId },
  );

  if (!summary) return null;

  const fallbackRefunds =
    statusFilter === "ALL"
      ? summary.refunds
      : summary.refunds.filter((r) => r.status === statusFilter);

  const pageData = hasUserId ? data?.data : null;
  const items = hasUserId ? (pageData?.content ?? []) : fallbackRefunds;
  const totalPages = hasUserId ? (pageData?.totalPages ?? 1) : 1;
  const totalElements = hasUserId ? (pageData?.totalElements ?? 0) : fallbackRefunds.length;

  const displayName =
    summary.customer?.fullName?.trim() ||
    (summary.userId ? t("admin.orders.lookup.name") : t("admin.refunds.page.historyUsers.guestUser"));

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col overflow-hidden p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/60">
          <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
            <div className="space-y-1">
              <DialogTitle className="flex items-center gap-2 text-base">
                <History className="h-4.5 w-4.5 text-primary" />
                <span>{t("admin.refunds.page.historyUsers.modalTitle", { name: displayName })}</span>
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-3 text-xs">
                {summary.userId && (
                  <span className="font-mono font-semibold text-foreground">
                    ID #{summary.userId}
                  </span>
                )}
                {summary.customer?.phoneNumber && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="h-3 w-3" />
                    {summary.customer.phoneNumber}
                  </span>
                )}
                {summary.customer?.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3 w-3" />
                    {summary.customer.email}
                  </span>
                )}
              </DialogDescription>
            </div>

            <UserProfilePill userId={summary.userId} onNavigate={onClose} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5 text-blue-600" />
                {t("admin.refunds.page.historyUsers.kpiTotal")}
              </p>
              <p className="text-lg font-bold mt-0.5 font-mono">
                {formatNumber(summary.totalCount)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-900/50 p-3">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t("admin.refunds.page.historyUsers.kpiCompleted", {
                  count: summary.completedCount,
                })}
              </p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 font-mono">
                {formatCurrency(summary.completedAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                {t("admin.refunds.page.historyUsers.kpiPendingRejected")}
              </p>
              <p className="text-sm font-semibold mt-1 flex items-center gap-3">
                <span className="text-amber-700 dark:text-amber-300">
                  {t("admin.refunds.page.historyUsers.pendingShort", {
                    count: summary.pendingCount,
                  })}
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  {t("admin.refunds.page.historyUsers.rejectedShort", {
                    count: summary.rejectedCount,
                  })}
                </span>
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg">
              {MODAL_STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setPage(0);
                    }}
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
            <span className="text-[11px] text-muted-foreground">
              {isFetching
                ? t("common.loadingEllipsis")
                : t("admin.payments.refund.count", { total: formatNumber(totalElements) })}
            </span>
          </div>

          {error && <ReportErrorState error={error} onRetry={refetch} />}

          {isLoading && hasUserId ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
              {t("admin.payments.refund.empty")}
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((refund) => {
                const transferRef = cleanTransferRef(refund.bankTransferRef);
                const reasonText = cleanReason(refund.reason);
                const rateInfo = getRefundRateInfo(refund);
                const pctLabel = formatRefundPercent(rateInfo.percent);
                return (
                  <div
                    key={refund.id}
                    className="rounded-xl border border-border/80 bg-card p-3.5 space-y-2.5 hover:border-border transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenRefundDetail(refund)}
                          className="font-mono font-bold text-sm text-primary hover:underline cursor-pointer"
                          title={t("admin.refunds.page.table.viewTicketDetail")}
                        >
                          #{refund.id}
                        </button>
                        <MetaBadge meta={refundStatusMeta(refund.status)} />
                        <RefundIncidentLink
                          reason={refund.reason}
                          orderCode={refund.order?.orderCode}
                          onNavigate={onClose}
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(refund.amount)}
                        </span>
                        {pctLabel && (
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-semibold py-0 px-1.5"
                          >
                            {pctLabel}
                          </Badge>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1 cursor-pointer"
                          onClick={() => onOpenRefundDetail(refund)}
                        >
                          <Eye className="h-3 w-3" />
                          {t("button.detail")}
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs bg-muted/30 rounded-lg p-2.5 border border-border/40">
                      <div className="space-y-0.5">
                        <span className="text-[10px] text-muted-foreground uppercase">
                          {t("common.order")}
                        </span>
                        <div>
                          <RefundOrderLink
                            orderId={refund.orderId}
                            order={refund.order}
                            onNavigate={onClose}
                          />
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[10px] text-muted-foreground uppercase">
                          {t("admin.users.activity.paymentCode")}
                        </span>
                        <div>
                          <RefundPaymentButton
                            paymentId={refund.paymentId}
                            referenceId={refund.paymentReferenceId}
                            onOpenPayment={onOpenPayment}
                          />
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[10px] text-muted-foreground uppercase">
                          {t("admin.payments.detail.refundTxnId")}
                        </span>
                        <div className="text-[11px]">
                          <CopyableCode
                            value={refund.transactionId || `RF-${refund.id}`}
                          />
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[10px] text-muted-foreground uppercase">
                          {t("common.time")}
                        </span>
                        <p className="font-mono text-[11px] text-foreground">
                          {refund.requestedAt ? formatDateTime(refund.requestedAt) : EMPTY_VALUE}
                        </p>
                      </div>
                    </div>

                    {(reasonText || transferRef || refund.rejectionReason) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        {reasonText ? (
                          <span className="italic line-clamp-2 flex-1 min-w-[200px]">
                            “{reasonText}”
                          </span>
                        ) : (
                          <span />
                        )}
                        <div className="flex items-center gap-3 shrink-0">
                          {transferRef && (
                            <span className="inline-flex items-center gap-1">
                              <span>{t("admin.refunds.page.table.transferRef")}</span>
                              <CopyableCode value={transferRef} className="text-[11px]" />
                            </span>
                          )}
                          {refund.rejectionReason && (
                            <span className="inline-flex items-center gap-1 text-rose-600">
                              <XCircle className="h-3 w-3" />
                              {refund.rejectionReason}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-3 border-t border-border/60 flex flex-wrap items-center justify-between sm:justify-between gap-2">
          {totalPages > 1 ? (
            <div className="flex items-center gap-2 text-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                {t("admin.refunds.page.historyUsers.prevPage")}
              </Button>
              <span className="font-mono text-muted-foreground">
                {page + 1} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("admin.refunds.page.historyUsers.nextPage")}
              </Button>
            </div>
          ) : (
            <span />
          )}

          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("button.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

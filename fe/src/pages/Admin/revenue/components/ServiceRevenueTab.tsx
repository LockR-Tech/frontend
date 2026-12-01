import { useTranslation } from "react-i18next";
import { Eye } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  MetaBadge,
  ReportErrorState,
  revenueServiceMeta,
} from "~/components/shared/reporting";
import { Skeleton } from "~/components/ui/skeleton";
import { useGetRevenueByServiceQuery } from "~/stores/apis/admin/revenue";
import {
  EMPTY_VALUE,
  formatCurrency,
  formatNumber,
  formatPercent,
} from "~/lib/report-format";
import type { DateRangeValue } from "~/components/shared/reporting";
import type { RevenueEntryKind } from "~/types/admin/reporting";
import type { RevenueOrdersTarget } from "./RevenueOrdersModal";

interface ServiceRevenueTabProps {
  range: DateRangeValue;
  skip: boolean;
  onViewOrders?: (target: RevenueOrdersTarget) => void;
  /** Bấm số tiền / số đơn đã thu ⇒ các khoản tạo nên con số. */
  onShowEntries?: (kind: RevenueEntryKind, label: string, serviceType: string) => void;
}

/**
 * Doanh thu theo loại dịch vụ (§ 3.4). Dòng `OVERTIME_FEE` không phải một loại đơn:
 * đó là phần phí quá hạn đã thu, backend tách khỏi dòng loại đơn để không đếm hai lần.
 */
export function ServiceRevenueTab({
  range,
  skip,
  onViewOrders,
  onShowEntries,
}: ServiceRevenueTabProps) {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch } = useGetRevenueByServiceQuery(range, {
    skip,
  });

  if (error) {
    return (
      <ReportErrorState
        error={error}
        onRetry={refetch}
        title={t("admin.revenue.service.loadFailed")}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  const items = data?.data.items ?? [];
  const total = data?.data.totalRevenue ?? 0;

  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-10 text-center">
        {t("admin.revenue.service.empty")}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => {
        const meta = revenueServiceMeta(item.serviceType);
        const isOvertime = item.serviceType === "OVERTIME_FEE";
        const share = item.sharePct ?? (total > 0 ? (item.revenue / total) * 100 : 0);

        return (
          <div
            key={item.serviceType}
            className="rounded-xl border border-border bg-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MetaBadge meta={meta} />
                {!isOvertime && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs gap-1.5 hover:bg-primary/5 hover:text-primary hover:border-primary/30"
                    data-tour={index === 0 ? "revenue-service-view-orders" : undefined}
                    disabled={item.paidOrderCount === 0 && item.orderCount === 0}
                    onClick={() =>
                      onViewOrders?.({
                        type: "SERVICE",
                        serviceType: item.serviceType,
                        label: meta.label,
                        paidOrderCount: item.paidOrderCount,
                      })
                    }
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t("admin.revenue.actions.viewOrders", "Xem đơn")}</span>
                  </Button>
                )}
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-foreground leading-tight">
                  {formatCurrency(item.revenue)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t("admin.revenue.service.share", {
                    percent: formatPercent(item.sharePct),
                  })}
                </p>
              </div>
            </div>

            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary/70"
                style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
              />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
              {[
                {
                  label: t("admin.payments.refunds"),
                  value: formatCurrency(item.refundAmount),
                  onClick: () => onShowEntries?.("REFUNDS", meta.label, item.serviceType),
                },
                {
                  label: t("admin.revenue.columns.net"),
                  value: formatCurrency(item.netRevenue),
                  onClick: () => onShowEntries?.("NET", meta.label, item.serviceType),
                },
                {
                  label: t("admin.revenue.columns.newOrders"),
                  value: isOvertime ? EMPTY_VALUE : formatNumber(item.orderCount),
                  onClick: () =>
                    onViewOrders?.({
                      type: "SERVICE",
                      serviceType: item.serviceType,
                      label: meta.label,
                      paidOrderCount: item.paidOrderCount,
                    }),
                },
                {
                  label: t("admin.revenue.columns.paidOrders"),
                  value: formatNumber(item.paidOrderCount),
                  onClick: () => onShowEntries?.("PAYMENTS", meta.label, item.serviceType),
                },
                {
                  label: t("admin.revenue.columns.paymentCount"),
                  value: isOvertime ? EMPTY_VALUE : formatNumber(item.paymentCount),
                  onClick: () => onShowEntries?.("PAYMENTS", meta.label, item.serviceType),
                },
              ].map(({ label, value, onClick }) => (
                // Phí quá hạn là phần tách ra từ đơn, không có khoản thu riêng để liệt kê.
                <button
                  key={label}
                  type="button"
                  disabled={isOvertime}
                  onClick={onClick}
                  className="rounded-md p-1 text-left enabled:hover:bg-muted/60"
                >
                  <p className="text-muted-foreground">{label}</p>
                  <p className="font-medium">{value}</p>
                </button>
              ))}
            </div>

            {isOvertime && (
              <p className="text-[11px] text-muted-foreground">
                {t("admin.revenue.service.overtimeNote")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

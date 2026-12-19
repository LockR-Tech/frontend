import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CardFilterChip } from "~/components/shared/card-filter-chip";
import { PageHeader } from "~/components/shared/page-header";
import { Card, CardContent } from "~/components/ui/card";
import { TableToolbar } from "~/components/shared/data-table";
import { ReportErrorState } from "~/components/shared/reporting";
import { OrderTable } from "./components/OrderTable";
import { OrderFilters } from "./components/OrderFilters";
import { OrderStatusUpdateModal } from "./components/OrderStatusUpdateModal";
import { OverdueRetrievalPanel } from "./components/OverdueRetrievalPanel";
import { useOrders } from "./hooks/useOrders";
import { formatNumber } from "~/lib/report-format";
import type { AdminOrder } from "~/types/admin/reporting";

const ORDER_SCOPES = ["storeId", "lockerId", "userId"] as const;

export default function OrdersPage() {
  const {
    orders,
    isLoading,
    isFetching,
    error,
    refetch,
    filters,
    setFilter,
    setDateRange,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    totalElements,
    hasActiveFilters,
    clearFilters,
  } = useOrders();
  const { t } = useTranslation();

  // Vào từ một con số của cửa hàng / kiosk / khách: danh sách chỉ gồm đơn của nơi đó.
  const [urlParams, setUrlParams] = useSearchParams();
  const scopes = ORDER_SCOPES.filter((key) => urlParams.get(key));
  const clearScope = (key: (typeof ORDER_SCOPES)[number]) =>
    setUrlParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(key);
        next.set("page", "0");
        return next;
      },
      { replace: true },
    );

  const [editingOrder, setEditingOrder] = useState<AdminOrder | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.orders.title")}
        description={t("admin.orders.pageDescription")}
      />

      {error && <ReportErrorState error={error} onRetry={refetch} />}

      {/* Đơn quá hạn còn ở kiosk chờ KTV mang về kho — chuyển giao / xác nhận nhận vào kho ở đây. */}
      <OverdueRetrievalPanel />

      <Card data-tour="orders-list" className="border-0 shadow-sm">
        <CardContent className="p-6 space-y-4">
          <div data-tour="orders-filters" className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
            <OrderFilters
              filters={filters}
              onFilterChange={setFilter}
              onDateRangeChange={setDateRange}
            />

            <div data-tour="orders-toolbar">
              <TableToolbar
                onRefresh={refetch}
                onClearFilters={clearFilters}
                canClearFilters={hasActiveFilters}
              />
            </div>
          </div>

          {scopes.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {scopes.map((key) => (
                <CardFilterChip
                  key={key}
                  label={t(`admin.orders.scope.${key}`, { id: urlParams.get(key) })}
                  count={totalElements}
                  onClear={() => clearScope(key)}
                />
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            {isFetching
              ? t("common.loadingEllipsis")
              : t("admin.orders.matchCount", { total: formatNumber(totalElements) })}
          </p>

          <div data-tour="orders-table">
          <OrderTable
            orders={orders}
            isLoading={isLoading}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            totalElements={totalElements}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            onUpdateStatus={setEditingOrder}
          />
          </div>
        </CardContent>
      </Card>

      <OrderStatusUpdateModal
        order={editingOrder}
        onClose={() => setEditingOrder(null)}
        onUpdated={refetch}
      />
    </div>
  );
}

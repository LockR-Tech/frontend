import { createColumnHelper } from "@tanstack/react-table";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, MoreHorizontal, Package } from "lucide-react";
import { DataTable } from "~/components/shared/data-table";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  MetaBadge,
  paymentMethodMeta,
  paymentStatusMeta,
} from "~/components/shared/reporting";
import { formatDate, formatTime } from "~/lib/datetime";
import { EMPTY_VALUE, formatCurrency } from "~/lib/report-format";
import type { AdminPayment } from "~/types/admin/reporting";

interface PaymentTableProps {
  payments: AdminPayment[];
  isLoading: boolean;
  onViewDetail: (id: number) => void;
  page: number;
  pageSize: number;
  totalPages: number;
  totalElements: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const columnHelper = createColumnHelper<AdminPayment>();

export function PaymentTable({
  payments,
  isLoading,
  onViewDetail,
  page,
  pageSize,
  totalPages,
  totalElements,
  onPageChange,
  onPageSizeChange,
}: PaymentTableProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const columns = [
    columnHelper.accessor("id", {
      header: t("admin.payments.table.transaction"),
      cell: ({ row }) => {
        const payment = row.original;
        return (
          <div className="min-w-0" data-tour={row.index === 0 ? "payments-first-row" : undefined}>
            {/* Giao dịch không có tên; mã tham chiếu là thứ đối soát được với cổng
                thanh toán nên đưa lên làm nhãn chính, thu gọn vừa khung bảng (mã cổng đầy đủ ở chi tiết). */}
            <p className="font-mono font-semibold text-sm text-foreground truncate max-w-[140px]">
              {payment.referenceId ??
                t("admin.payments.table.transactionId", { id: payment.id })}
            </p>
            {payment.referenceId && (
              <p className="text-[11px] text-muted-foreground">
                {t("admin.payments.table.transactionId", { id: payment.id })}
              </p>
            )}
          </div>
        );
      },
    }),

    columnHelper.accessor("customer", {
      header: t("common.customer"),
      cell: ({ row }) => {
        const { customer } = row.original;
        return (
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground truncate max-w-[135px]">
              {customer?.fullName || t("admin.orders.lookup.customerName")}
            </p>
            <p className="text-[11px] text-muted-foreground font-mono truncate max-w-[135px]">
              {customer?.phoneNumber || EMPTY_VALUE}
            </p>
          </div>
        );
      },
    }),

    columnHelper.accessor("order", {
      header: t("common.order"),
      cell: ({ row }) => {
        const payment = row.original;
        const order = payment.order;
        if (!order) {
          if (!payment.orderId) {
            return <span className="text-xs text-muted-foreground">{EMPTY_VALUE}</span>;
          }
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/admin/orders/${payment.orderId}`);
              }}
              className="text-left text-xs font-mono text-primary hover:underline"
            >
              #{payment.orderId}
            </button>
          );
        }
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/admin/orders/${order.id}`);
            }}
            className="text-left min-w-0 hover:underline max-w-[125px]"
          >
            <p className="text-sm font-mono text-foreground truncate flex items-center gap-1">
              <Package className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="truncate">{order.orderCode ?? t("admin.orders.noCode")}</span>
            </p>
          </button>
        );
      },
    }),

    columnHelper.accessor("amount", {
      header: t("admin.payments.amount"),
      cell: ({ row }) => {
        const payment = row.original;
        const refunded = payment.refundedAmount ?? 0;
        return (
          <div className="text-right tabular-nums">
            <p className="font-semibold text-sm text-foreground">
              {formatCurrency(payment.amount)}
            </p>
            {refunded > 0 && (
              <p className="text-[11px] text-violet-600 dark:text-violet-400">
                {t("admin.payments.table.refundedAmount", {
                  amount: formatCurrency(refunded),
                })}
              </p>
            )}
          </div>
        );
      },
    }),

    columnHelper.accessor("status", {
      header: t("common.status"),
      cell: ({ row }) => (
        <div className="min-w-0">
          <MetaBadge meta={paymentStatusMeta(row.original.status)} />
          <p className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[130px]">
            {paymentMethodMeta(row.original.method).label}
          </p>
        </div>
      ),
    }),

    columnHelper.accessor("createdAt", {
      header: t("common.time"),
      cell: ({ row }) => {
        const primaryAt = row.original.paidAt ?? row.original.createdAt;
        if (!primaryAt) {
          return <span className="text-xs text-muted-foreground">{EMPTY_VALUE}</span>;
        }
        return (
          <div className="font-mono text-xs leading-tight tabular-nums">
            <p className="text-foreground">{formatDate(primaryAt)}</p>
            <p className="text-[11px] text-muted-foreground">{formatTime(primaryAt)}</p>
          </div>
        );
      },
    }),

    columnHelper.display({
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal size={16} className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem
              className="cursor-pointer"
              onClick={() => onViewDetail(row.original.id)}
            >
              <Eye className="mr-2 h-4 w-4" />
              {t("dropdown.viewDetail")}
            </DropdownMenuItem>
            {row.original.order && (
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={() => navigate(`/admin/orders/${row.original.order!.id}`)}
              >
                <Package className="mr-2 h-4 w-4" />
                {t("admin.payments.table.openOrder")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    }),
  ];

  return (
    <DataTable
      onRowClick={(payment) => onViewDetail(payment.id)}
      columns={columns}
      data={payments}
      isLoading={isLoading}
      emptyMessage={t("admin.payments.table.empty")}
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

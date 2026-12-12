import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "~/components/shared/data-table";
import {
  MetaBadge,
  ReportErrorState,
  orderPaymentStatusMeta,
  orderStatusMeta,
  orderTypeMeta,
  paymentMethodMeta,
  paymentStatusMeta,
  refundStatusMeta,
} from "~/components/shared/reporting";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Badge } from "~/components/ui/badge";
import { useGetAllFeedbackQuery } from "~/stores/apis/admin/feedbackApi";
import { useGetAssistantConversationsQuery } from "~/stores/apis/admin/knowledge";
import { useGetAllAdminReportsQuery } from "~/stores/apis/admin/lockerOps";
import { useGetAllNotificationsQuery } from "~/stores/apis/admin/notifications";
import { useSearchAdminOrdersQuery } from "~/stores/apis/admin/orders";
import {
  useGetAdminRefundsQuery,
  useSearchAdminPaymentsQuery,
} from "~/stores/apis/admin/payments";
import { extractList } from "~/lib/extract-list";
import { formatDateTime } from "~/lib/datetime";
import { formatCurrency, formatDayLabel } from "~/lib/report-format";
import {
  filterAssistantConversations,
  filterFeedbacks,
  filterNotifications,
  filterRefunds,
  filterReports,
} from "~/lib/user-activity-filters";
import { CardFilterChip } from "~/components/shared/card-filter-chip";
import type { AdminNotificationResponse } from "~/types";
import {
  ADMIN_ORDER_PAYMENT_STATUSES,
  ADMIN_ORDER_STATUSES,
  ADMIN_ORDER_TYPES,
  ADMIN_PAYMENT_METHODS,
  ADMIN_PAYMENT_STATUSES,
  type AdminOrder,
  type AdminPayment,
  type AdminRefund,
} from "~/types/admin/reporting";
import type { FeedbackDTO } from "~/types/admin/feedback";
import type { AssistantConversationView } from "~/stores/apis/admin/knowledge";
import type { LockerReportResponse } from "~/stores/apis/admin/lockerOps";
import { AssistantReplyPreview } from "../../knowledge/AssistantReplyPreview";
import { ConversationDetailSheet } from "../../knowledge/ConversationDetailSheet";
import { PaymentDetailModal } from "../../payments/components/PaymentDetailModal";
import { ActionLogPanel } from "../../audit-logs/components/ActionLogPanel";
import { ActivityFilterBar } from "./ActivityFilterBar";
import { UserLoyaltySection } from "./UserLoyaltySection";

const PAGE_SIZE = 10;
const NEWEST_FIRST = "createdAt,desc";
const TAB_IDS = [
  "orders",
  "received",
  "payments",
  "refunds",
  "loyalty",
  "feedback",
  "reports",
  "notifications",
  "assistant",
  "audit",
] as const;
type TabId = (typeof TAB_IDS)[number];

// Trạng thái lạ hiện nguyên mã.
const REPORT_STATUS_KEY: Record<string, string> = {
  OPEN: "admin.maintenance.status.openAwaitingTech",
  IN_PROGRESS: "admin.maintenance.status.inProgress",
  RESOLVED: "admin.maintenance.status.resolved",
  REJECTED: "admin.maintenance.status.rejected",
};

const LINK_CLASS = "font-mono text-xs font-medium text-primary hover:underline";

function useDebouncedValue(value: string, delayMs = 150) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setDebounced("");
      return;
    }
    const timer = setTimeout(() => setDebounced(trimmed), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function Time({ value }: { value: string | null | undefined }) {
  return (
    <span className="text-xs text-muted-foreground whitespace-nowrap">
      {value ? formatDateTime(value) : "—"}
    </span>
  );
}

function OrderLink({ id, code }: { id: number | null | undefined; code?: string | null }) {
  if (!id) return <span className="text-muted-foreground">—</span>;
  return (
    <Link to={`/admin/orders/${id}`} className={LINK_CLASS}>
      {code || `#${id}`}
    </Link>
  );
}

function usePaging() {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(PAGE_SIZE);
  return {
    page,
    size,
    setPage,
    pagination: (total: number, pages: number) => ({
      pageIndex: page,
      pageSize: size,
      pageCount: Math.max(1, pages),
      totalRows: total,
      onPageChange: setPage,
      onPageSizeChange: (next: number) => {
        setSize(next);
        setPage(0);
      },
    }),
  };
}

/** Lỗi của từng tab hiện ngay trong tab đó, không kéo đổ cả trang chi tiết. */
function Panel({
  error,
  onRetry,
  children,
}: {
  error: unknown;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (error) {
    return (
      <ReportErrorState
        error={error as Parameters<typeof ReportErrorState>[0]["error"]}
        onRetry={onRetry}
        title={t("admin.users.activity.loadFailed")}
      />
    );
  }
  return <>{children}</>;
}

function OrdersPanel({
  userId,
  received,
  range,
  onClearRange,
}: {
  userId: number;
  received?: boolean;
  /** Chỉ đơn tạo trong khoảng ngày (bấm từ thẻ số đơn 12 tháng). */
  range?: { from: string; to: string } | null;
  onClearRange?: () => void;
}) {
  const { t } = useTranslation();
  const { page, size, setPage, pagination } = usePaging();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [type, setType] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const q = useDebouncedValue(search);

  useEffect(() => {
    setPage(0);
  }, [q, status, type, paymentStatus, setPage]);

  const { data, isLoading, error, refetch } = useSearchAdminOrdersQuery({
    page,
    size,
    sort: NEWEST_FIRST,
    ...(received ? { receiverUserId: userId } : { userId }),
    ...(range ?? {}),
    ...(q ? { q } : {}),
    ...(status !== "ALL" ? { status: [status] } : {}),
    ...(type !== "ALL" ? { type: [type] } : {}),
    ...(paymentStatus !== "ALL" ? { paymentStatus: [paymentStatus] } : {}),
  });
  const result = data?.data;

  const columns = useMemo<ColumnDef<AdminOrder>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.orderCode"),
        cell: ({ row }) => <OrderLink id={row.original.id} code={row.original.orderCode} />,
      },
      {
        id: "type",
        header: t("admin.users.activity.type"),
        cell: ({ row }) => <MetaBadge meta={orderTypeMeta(row.original.type)} hideIcon />,
      },
      {
        id: "status",
        header: t("common.status"),
        cell: ({ row }) => <MetaBadge meta={orderStatusMeta(row.original.status)} hideIcon />,
      },
      {
        id: "payment",
        header: t("admin.users.activity.paymentStatus"),
        cell: ({ row }) => <MetaBadge meta={orderPaymentStatusMeta(row.original.paymentStatus)} hideIcon />,
      },
      {
        id: "total",
        header: t("admin.users.activity.amount"),
        cell: ({ row }) => formatCurrency(row.original.totalPrice),
      },
      {
        id: "createdAt",
        header: t("common.createdAt"),
        cell: ({ row }) => <Time value={row.original.createdAt} />,
      },
    ],
    [t],
  );

  const hasFilters = Boolean(search || status !== "ALL" || type !== "ALL" || paymentStatus !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
    setType("ALL");
    setPaymentStatus("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.ordersPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: type,
            onChange: setType,
            placeholder: t("admin.users.activity.type"),
            widthClass: "w-36",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allTypes") },
              ...ADMIN_ORDER_TYPES.map((v) => ({ value: v, label: orderTypeMeta(v).label })),
            ],
          },
          {
            value: status,
            onChange: setStatus,
            placeholder: t("common.status"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allStatuses") },
              ...ADMIN_ORDER_STATUSES.map((v) => ({ value: v, label: orderStatusMeta(v).label })),
            ],
          },
          {
            value: paymentStatus,
            onChange: setPaymentStatus,
            placeholder: t("admin.users.activity.paymentStatus"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allPayments") },
              ...ADMIN_ORDER_PAYMENT_STATUSES.map((v) => ({
                value: v,
                label: orderPaymentStatusMeta(v).label,
              })),
            ],
          },
        ]}
      />
      {range && (
        <div className="mb-3">
          <CardFilterChip
            label={t("admin.users.detail.ordersRange", {
              from: formatDayLabel(range.from),
              to: formatDayLabel(range.to),
            })}
            count={result?.totalElements ?? 0}
            onClear={() => onClearRange?.()}
          />
        </div>
      )}
      <DataTable
        columns={columns}
        data={result?.content ?? []}
        isLoading={isLoading}
        emptyMessage={t(received ? "admin.users.activity.emptyReceived" : "admin.users.activity.emptyOrders")}
        serverPagination={pagination(result?.totalElements ?? 0, result?.totalPages ?? 1)}
      />
    </Panel>
  );
}

function PaymentsPanel({ userId, onOpenPayment }: { userId: number; onOpenPayment: (id: number) => void }) {
  const { t } = useTranslation();
  const { page, size, setPage, pagination } = usePaging();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [method, setMethod] = useState("ALL");
  const q = useDebouncedValue(search);

  useEffect(() => {
    setPage(0);
  }, [q, status, method, setPage]);

  const { data, isLoading, error, refetch } = useSearchAdminPaymentsQuery({
    page,
    size,
    userId,
    sort: NEWEST_FIRST,
    ...(q ? { q } : {}),
    ...(status !== "ALL" ? { status: [status] } : {}),
    ...(method !== "ALL" ? { method: [method] } : {}),
  });
  const result = data?.data;

  const columns = useMemo<ColumnDef<AdminPayment>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.paymentCode"),
        cell: ({ row }) => (
          <button type="button" className={LINK_CLASS} onClick={() => onOpenPayment(row.original.id)}>
            {row.original.referenceId || `#${row.original.id}`}
          </button>
        ),
      },
      {
        id: "order",
        header: t("common.order"),
        cell: ({ row }) => (
          <OrderLink id={row.original.order?.id ?? row.original.orderId} code={row.original.order?.orderCode} />
        ),
      },
      {
        id: "method",
        header: t("admin.users.activity.method"),
        cell: ({ row }) => <MetaBadge meta={paymentMethodMeta(row.original.method)} hideIcon />,
      },
      {
        id: "amount",
        header: t("admin.users.activity.amount"),
        cell: ({ row }) => formatCurrency(row.original.amount),
      },
      {
        id: "status",
        header: t("common.status"),
        cell: ({ row }) => <MetaBadge meta={paymentStatusMeta(row.original.status)} hideIcon />,
      },
      {
        id: "createdAt",
        header: t("common.createdAt"),
        cell: ({ row }) => <Time value={row.original.createdAt} />,
      },
    ],
    [t, onOpenPayment],
  );

  const hasFilters = Boolean(search || status !== "ALL" || method !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
    setMethod("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.paymentsPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: status,
            onChange: setStatus,
            placeholder: t("common.status"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allStatuses") },
              ...ADMIN_PAYMENT_STATUSES.map((v) => ({ value: v, label: paymentStatusMeta(v).label })),
            ],
          },
          {
            value: method,
            onChange: setMethod,
            placeholder: t("admin.users.activity.method"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allMethods") },
              ...ADMIN_PAYMENT_METHODS.map((v) => ({ value: v, label: paymentMethodMeta(v).label })),
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={result?.content ?? []}
        isLoading={isLoading}
        emptyMessage={t("admin.users.activity.emptyPayments")}
        serverPagination={pagination(result?.totalElements ?? 0, result?.totalPages ?? 1)}
      />
    </Panel>
  );
}

function RefundsPanel({ userId, onOpenPayment }: { userId: number; onOpenPayment: (id: number) => void }) {
  const { t } = useTranslation();
  const { page, size, setPage, pagination } = usePaging();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");

  useEffect(() => {
    setPage(0);
  }, [status, setPage]);

  const { data, isLoading, error, refetch } = useGetAdminRefundsQuery({
    page,
    size,
    userId,
    ...(status !== "ALL" ? { status: [status] } : {}),
  });
  const result = data?.data;
  const rows = useMemo(() => filterRefunds(result?.content ?? [], { q: search }), [result?.content, search]);

  const columns = useMemo<ColumnDef<AdminRefund>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.refundCode"),
        cell: ({ row }) =>
          row.original.orderId ? (
            <Link to={`/admin/refunds?orderId=${row.original.orderId}`} className={LINK_CLASS}>
              #{row.original.id}
            </Link>
          ) : (
            <span className="font-mono text-xs">#{row.original.id}</span>
          ),
      },
      {
        id: "payment",
        header: t("admin.users.activity.paymentCode"),
        cell: ({ row }) => (
          <button type="button" className={LINK_CLASS} onClick={() => onOpenPayment(row.original.paymentId)}>
            {row.original.paymentReferenceId || `#${row.original.paymentId}`}
          </button>
        ),
      },
      {
        id: "order",
        header: t("common.order"),
        cell: ({ row }) => (
          <OrderLink id={row.original.order?.id ?? row.original.orderId} code={row.original.order?.orderCode} />
        ),
      },
      {
        id: "amount",
        header: t("admin.users.activity.amount"),
        cell: ({ row }) => formatCurrency(row.original.amount),
      },
      {
        id: "status",
        header: t("common.status"),
        cell: ({ row }) => <MetaBadge meta={refundStatusMeta(row.original.status)} hideIcon />,
      },
      {
        id: "reason",
        header: t("admin.users.activity.reason"),
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[260px] text-xs">{row.original.reason || "—"}</span>
        ),
      },
      {
        id: "requestedAt",
        header: t("admin.users.activity.requestedAt"),
        cell: ({ row }) => <Time value={row.original.requestedAt} />,
      },
    ],
    [t, onOpenPayment],
  );

  const hasFilters = Boolean(search || status !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.refundsPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: status,
            onChange: setStatus,
            placeholder: t("common.status"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allStatuses") },
              { value: "PENDING", label: refundStatusMeta("PENDING").label },
              { value: "COMPLETED", label: refundStatusMeta("COMPLETED").label },
              { value: "REJECTED", label: refundStatusMeta("REJECTED").label },
              { value: "FAILED", label: refundStatusMeta("FAILED").label },
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        emptyMessage={t("admin.users.activity.emptyRefunds")}
        serverPagination={pagination(result?.totalElements ?? 0, result?.totalPages ?? 1)}
      />
    </Panel>
  );
}

function FeedbackPanel({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const { page, size, setPage, pagination } = usePaging();
  const [search, setSearch] = useState("");
  const [resolvedFilter, setResolvedFilter] = useState("ALL");
  const [ratingFilter, setRatingFilter] = useState<"ALL" | "5" | "4_PLUS" | "LOW">("ALL");

  useEffect(() => {
    setPage(0);
  }, [resolvedFilter, setPage]);

  const { data, isLoading, error, refetch } = useGetAllFeedbackQuery({
    page,
    size,
    userId,
    ...(resolvedFilter === "RESOLVED"
      ? { isResolved: true }
      : resolvedFilter === "PENDING"
        ? { isResolved: false }
        : {}),
  });
  const result = data?.data;
  const rows = useMemo(
    () => filterFeedbacks(result?.content ?? [], { q: search, ratingFilter }),
    [result?.content, search, ratingFilter],
  );

  const columns = useMemo<ColumnDef<FeedbackDTO>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.feedbackCode"),
        cell: ({ row }) => (
          <Link to={`/admin/feedback/${row.original.id}`} className={LINK_CLASS}>
            #{row.original.id}
          </Link>
        ),
      },
      {
        id: "rating",
        header: t("admin.users.activity.rating"),
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 text-sm font-medium">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {row.original.rating}
          </span>
        ),
      },
      {
        id: "comment",
        header: t("admin.users.activity.comment"),
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[320px] text-xs">{row.original.comment || "—"}</span>
        ),
      },
      {
        id: "order",
        header: t("common.order"),
        cell: ({ row }) => <OrderLink id={row.original.relatedOrderId} code={row.original.orderCode} />,
      },
      {
        id: "status",
        header: t("common.status"),
        cell: ({ row }) => (
          <Badge variant="outline">
            {t(row.original.isResolved ? "admin.users.activity.resolved" : "admin.users.activity.unresolved")}
          </Badge>
        ),
      },
      {
        id: "createdAt",
        header: t("common.createdAt"),
        cell: ({ row }) => <Time value={row.original.createdAt} />,
      },
    ],
    [t],
  );

  const hasFilters = Boolean(search || resolvedFilter !== "ALL" || ratingFilter !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setResolvedFilter("ALL");
    setRatingFilter("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.feedbackPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: resolvedFilter,
            onChange: setResolvedFilter,
            placeholder: t("common.status"),
            widthClass: "w-36",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allStatuses") },
              { value: "RESOLVED", label: t("admin.users.activity.resolved") },
              { value: "PENDING", label: t("admin.users.activity.unresolved") },
            ],
          },
          {
            value: ratingFilter,
            onChange: (v) => setRatingFilter(v as "ALL" | "5" | "4_PLUS" | "LOW"),
            placeholder: t("admin.users.activity.rating"),
            widthClass: "w-36",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allRatings") },
              { value: "5", label: t("admin.users.activity.filters.ratingFive") },
              { value: "4_PLUS", label: t("admin.users.activity.filters.ratingFourPlus") },
              { value: "LOW", label: t("admin.users.activity.filters.ratingLow") },
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        emptyMessage={t("admin.users.activity.emptyFeedback")}
        serverPagination={pagination(result?.totalElements ?? 0, result?.totalPages ?? 1)}
      />
    </Panel>
  );
}

function ReportsPanel({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const { data, isLoading, error, refetch } = useGetAllAdminReportsQuery({ userId });
  const reports = useMemo(() => extractList<LockerReportResponse>(data?.data), [data]);
  const filteredReports = useMemo(
    () => filterReports(reports, { q: search, status }),
    [reports, search, status],
  );

  const columns = useMemo<ColumnDef<LockerReportResponse>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.reportCode"),
        cell: ({ row }) => (
          <Link to={`/admin/maintenance?reportId=${row.original.id}`} className={LINK_CLASS}>
            #{row.original.id}
          </Link>
        ),
      },
      {
        id: "title",
        header: t("admin.users.activity.reportTitle"),
        cell: ({ row }) => <span className="line-clamp-2 max-w-[320px] text-xs">{row.original.title}</span>,
      },
      {
        id: "locker",
        header: t("admin.users.activity.locker"),
        cell: ({ row }) => (
          <Link to={`/admin/lockers/${row.original.lockerId}`} className={LINK_CLASS}>
            {row.original.lockerCode || row.original.lockerName || `#${row.original.lockerId}`}
            {row.original.boxNumber != null &&
              ` · ${t("admin.users.activity.box", { number: row.original.boxNumber })}`}
          </Link>
        ),
      },
      {
        id: "status",
        header: t("common.status"),
        cell: ({ row }) => {
          const key = REPORT_STATUS_KEY[row.original.status];
          return <Badge variant="outline">{key ? t(key) : row.original.status}</Badge>;
        },
      },
      {
        id: "createdAt",
        header: t("common.createdAt"),
        cell: ({ row }) => <Time value={row.original.createdAt} />,
      },
    ],
    [t],
  );

  const hasFilters = Boolean(search || status !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.reportsPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: status,
            onChange: setStatus,
            placeholder: t("common.status"),
            widthClass: "w-44",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allStatuses") },
              ...Object.entries(REPORT_STATUS_KEY).map(([value, key]) => ({
                value,
                label: t(key),
              })),
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={filteredReports}
        isLoading={isLoading}
        pageSize={PAGE_SIZE}
        emptyMessage={t("admin.users.activity.emptyReports")}
      />
    </Panel>
  );
}

function NotificationsPanel({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [referenceType, setReferenceType] = useState("ALL");
  const { data, isLoading, error, refetch } = useGetAllNotificationsQuery({ userId });
  const notifications = useMemo(() => extractList<AdminNotificationResponse>(data?.data), [data]);
  const filteredNotifications = useMemo(
    () => filterNotifications(notifications, { q: search, referenceType }),
    [notifications, search, referenceType],
  );

  const columns = useMemo<ColumnDef<AdminNotificationResponse>[]>(
    () => [
      {
        id: "title",
        header: t("admin.users.activity.notificationTitle"),
        cell: ({ row }) => <span className="text-sm font-medium">{row.original.title}</span>,
      },
      {
        id: "message",
        header: t("admin.users.activity.notificationMessage"),
        cell: ({ row }) => <span className="line-clamp-2 max-w-[420px] text-xs">{row.original.message}</span>,
      },
      {
        id: "order",
        header: t("common.order"),
        cell: ({ row }) => {
          const { referenceId, referenceType, relatedOrderId } = row.original;
          const isOrder = referenceType === "ORDER" || referenceType === "DELIVERY";
          return <OrderLink id={relatedOrderId ?? (isOrder ? referenceId : null)} />;
        },
      },
      {
        id: "createdAt",
        header: t("common.time"),
        cell: ({ row }) => <Time value={row.original.sentAt ?? row.original.createdAt} />,
      },
    ],
    [t],
  );

  const hasFilters = Boolean(search || referenceType !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setReferenceType("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.notificationsPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: referenceType,
            onChange: setReferenceType,
            placeholder: t("admin.users.activity.type"),
            widthClass: "w-40",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allTypes") },
              { value: "ORDER", label: t("admin.users.activity.filters.refOrder") },
              { value: "DELIVERY", label: t("admin.users.activity.filters.refDelivery") },
              { value: "REPORT", label: t("admin.users.activity.filters.refReport") },
              { value: "SYSTEM", label: t("admin.users.activity.filters.refSystem") },
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={filteredNotifications}
        isLoading={isLoading}
        pageSize={PAGE_SIZE}
        emptyMessage={t("admin.users.activity.emptyNotifications")}
      />
    </Panel>
  );
}

function AssistantPanel({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [replyState, setReplyState] = useState<"ALL" | "ANSWERED" | "REFUSED">("ALL");

  // Hội thoại mới với trợ lý không có tin realtime ⇒ tự làm mới mỗi 30 giây.
  const { data, isLoading, error, refetch } = useGetAssistantConversationsQuery({ userId, size: 100 }, { pollingInterval: 30_000 });
  const conversations = useMemo(() => extractList<AssistantConversationView>(data?.data), [data]);
  const filteredConversations = useMemo(
    () => filterAssistantConversations(conversations, { q: search, replyState }),
    [conversations, search, replyState],
  );

  const openDetail = (id: number) => {
    setOpenId(id);
    setSheetOpen(true);
  };

  const columns = useMemo<ColumnDef<AssistantConversationView>[]>(
    () => [
      {
        id: "code",
        header: t("admin.users.activity.conversationCode"),
        cell: ({ row }) => (
          <button
            type="button"
            className={LINK_CLASS}
            onClick={() => openDetail(row.original.id)}
          >
            #{row.original.id}
          </button>
        ),
      },
      {
        id: "title",
        header: t("admin.users.activity.customerQuestion"),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => openDetail(row.original.id)}
            className="text-left hover:text-primary transition-colors cursor-pointer"
          >
            <span className="line-clamp-2 max-w-[320px] text-xs font-medium text-foreground">
              {row.original.title || "—"}
            </span>
          </button>
        ),
      },
      {
        id: "reply",
        header: t("admin.users.activity.chatbotReply"),
        cell: ({ row }) => (
          <AssistantReplyPreview
            conversation={row.original}
            onOpen={() => openDetail(row.original.id)}
          />
        ),
      },
      {
        id: "messages",
        header: t("admin.users.activity.messageCount"),
        cell: ({ row }) => row.original.messageCount,
      },
      {
        id: "updatedAt",
        header: t("admin.users.detail.lastUpdated"),
        cell: ({ row }) => <Time value={row.original.updatedAt ?? row.original.createdAt} />,
      },
    ],
    [t],
  );

  const hasFilters = Boolean(search || replyState !== "ALL");
  const clearFilters = () => {
    setSearch("");
    setReplyState("ALL");
  };

  return (
    <Panel error={error} onRetry={refetch}>
      <ActivityFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("admin.users.activity.filters.assistantPlaceholder")}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        selects={[
          {
            value: replyState,
            onChange: (v) => setReplyState(v as "ALL" | "ANSWERED" | "REFUSED"),
            placeholder: t("common.status"),
            widthClass: "w-44",
            options: [
              { value: "ALL", label: t("admin.users.activity.filters.allReplies") },
              { value: "ANSWERED", label: t("admin.users.activity.filters.repliedOnly") },
              { value: "REFUSED", label: t("admin.users.activity.filters.refusedOnly") },
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={filteredConversations}
        isLoading={isLoading}
        pageSize={PAGE_SIZE}
        emptyMessage={t("admin.users.activity.emptyAssistant")}
      />
      <ConversationDetailSheet open={sheetOpen} conversationId={openId} onClose={() => setSheetOpen(false)} />
    </Panel>
  );
}

/**
 * Mọi dữ liệu gắn với người dùng, mỗi loại một tab. Tab chỉ gọi API khi được mở;
 * tab đang xem nằm trên URL để bấm sang đơn rồi quay lại vẫn đúng chỗ.
 */
export function UserActivityTabs({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const requested = searchParams.get("tab") as TabId | null;
  const tab: TabId = requested && TAB_IDS.includes(requested) ? requested : "orders";
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const patchParams = (patch: (params: URLSearchParams) => void) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        patch(params);
        return params;
      },
      { replace: true },
    );
  const dropRange = (params: URLSearchParams) => ["from", "to"].forEach((key) => params.delete(key));

  return (
    <>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          patchParams((params) => {
            params.set("tab", next);
            dropRange(params);
          })
        }
      >
        <TabsList className="h-auto max-w-full flex-wrap justify-start" data-tour="user-detail-tabs">
          {TAB_IDS.map((id) => (
            <TabsTrigger
              key={id}
              value={id}
              data-tour={({ orders: "user-tab-orders", payments: "user-tab-payments", loyalty: "user-tab-loyalty", assistant: "user-tab-assistant" } as Partial<Record<TabId, string>>)[id]}
            >
              {t(`admin.users.activity.tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="orders" className="mt-4" data-tour="user-panel-orders">
          <OrdersPanel
            key={`${from}-${to}`}
            userId={userId}
            range={from && to ? { from, to } : null}
            onClearRange={() => patchParams(dropRange)}
          />
        </TabsContent>
        <TabsContent value="received" className="mt-4">
          <OrdersPanel userId={userId} received />
        </TabsContent>
        <TabsContent value="payments" className="mt-4" data-tour="user-panel-payments">
          <PaymentsPanel userId={userId} onOpenPayment={setPaymentId} />
        </TabsContent>
        <TabsContent value="refunds" className="mt-4">
          <RefundsPanel userId={userId} onOpenPayment={setPaymentId} />
        </TabsContent>
        <TabsContent value="loyalty" className="mt-4">
          <UserLoyaltySection userId={userId} />
        </TabsContent>
        <TabsContent value="feedback" className="mt-4">
          <FeedbackPanel userId={userId} />
        </TabsContent>
        <TabsContent value="reports" className="mt-4">
          <ReportsPanel userId={userId} />
        </TabsContent>
        <TabsContent value="notifications" className="mt-4">
          <NotificationsPanel userId={userId} />
        </TabsContent>
        <TabsContent value="assistant" className="mt-4" data-tour="user-panel-assistant">
          <AssistantPanel userId={userId} />
        </TabsContent>
        <TabsContent value="audit" className="mt-4">
          <ActionLogPanel scope={{ actorUserId: userId }} />
        </TabsContent>
      </Tabs>
      <PaymentDetailModal paymentId={paymentId} onClose={() => setPaymentId(null)} />
    </>
  );
}

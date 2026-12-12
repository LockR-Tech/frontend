import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSearchAdminOrdersQuery } from "@/stores/apis/admin/orders";
import { useGetBusinessSettingsQuery } from "@/stores/apis/admin/businessSettings";
import { useGetAllAdminReportsQuery, type LockerReportResponse } from "@/stores/apis/admin/lockerOps";
import { useWebSocket } from "@/hooks/useWebSocket";
import { OrderSettingsKeys } from "~/constants/order-settings-keys";
import { toReportError } from "~/lib/report-error";
import type { AdminOrder, StorageReason, StorageStage } from "~/types/admin/reporting";

// Đơn quá hạn lấy hàng bị hệ thống (hoặc admin) chuyển sang lưu kho đều ở trạng thái EXPIRED, kèm giai đoạn:
// chờ KTV phụ trách tủ lấy đồ ra (ô còn giữ) → KTV đang mang về quầy → quầy đã nhận (mới trao trả).
export const STORED_STATUS = "EXPIRED";
/**
 * Mọi đơn của trang: quá hạn đã vào kho + kiện rơi KTV đã niêm phong về hub (F1-G27). Đơn kiện rơi không có giai
 * đoạn lưu kho — admin xử lý tiếp trên trang sự cố rơi kiện.
 */
const ALL_STORAGE_REASONS: StorageReason[] = ["OVERDUE", "DRONE_DROP"];

const DEFAULT_PAGE_SIZE = 20;
/** Hạn lấy mới nhất trước ≈ mới vào kho đầu tiên. */
export const DEFAULT_STORAGE_SORT = "pickupDeadline,desc";

/** Bộ lọc dựng sẵn của các thẻ thống kê: theo giai đoạn lưu kho, kiện rơi về hub hoặc còn nợ tiền. */
export type StorageView = "ALL" | StorageStage | "DRONE_DROP" | "UNPAID";

const VIEWS: StorageView[] = ["AWAITING_RETRIEVAL", "IN_TRANSIT", "DELIVERED", "IN_STORAGE", "DRONE_DROP", "UNPAID"];
const OPEN_TICKET = new Set(["OPEN", "IN_PROGRESS"]);

export interface StorageFilterState {
  q: string;
  type: string[];
  view: StorageView;
  sort: string;
}

function readList(params: URLSearchParams, key: string): string[] {
  const raw = params.get(key);
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function readView(value: string | null): StorageView {
  return VIEWS.includes(value as StorageView) ? (value as StorageView) : "ALL";
}

export function useStorageOrders() {
  const [urlParams, setUrlParams] = useSearchParams();

  const page = Math.max(0, Number(urlParams.get("page") ?? "0") || 0);
  const pageSize = Number(urlParams.get("size") ?? DEFAULT_PAGE_SIZE) || DEFAULT_PAGE_SIZE;

  const filters: StorageFilterState = useMemo(
    () => ({
      q: urlParams.get("q") ?? "",
      type: readList(urlParams, "type"),
      view: readView(urlParams.get("view")),
      sort: urlParams.get("sort") ?? DEFAULT_STORAGE_SORT,
    }),
    [urlParams],
  );

  const patchParams = useCallback(
    (patch: Record<string, string | string[] | number | undefined>, resetPage = true) => {
      setUrlParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            const text = Array.isArray(value) ? value.join(",") : value?.toString() ?? "";
            if (text === "" || (key === "view" && text === "ALL")) next.delete(key);
            else next.set(key, text);
          }
          if (resetPage) next.set("page", "0");
          return next;
        },
        { replace: true },
      );
    },
    [setUrlParams],
  );

  const setFilter = useCallback(
    <K extends keyof StorageFilterState>(key: K, value: StorageFilterState[K]) =>
      patchParams({ [key]: value }),
    [patchParams],
  );
  const setPage = useCallback((next: number) => patchParams({ page: next }, false), [patchParams]);
  const setPageSize = useCallback((next: number) => patchParams({ size: next }), [patchParams]);
  const clearFilters = useCallback(
    () => setUrlParams(new URLSearchParams(), { replace: true }),
    [setUrlParams],
  );

  // Backend cũ chưa cho sắp theo `pickupDeadline` (trả INVALID_SORT): lùi về `createdAt` cùng chiều,
  // gần đúng vì đơn tạo trước thường hết hạn trước. Nhớ trong phiên để không gọi lỗi lại.
  const [legacySort, setLegacySort] = useState(false);
  const effectiveSort =
    legacySort && filters.sort.startsWith("pickupDeadline")
      ? filters.sort.replace("pickupDeadline", "createdAt")
      : filters.sort;

  // "Tất cả" và "Kiện rơi về hub" lọc theo lý do lưu kho; các thẻ giai đoạn / còn nợ chỉ có đơn quá hạn (EXPIRED).
  const view = filters.view;
  const byReason = view === "ALL" || view === "DRONE_DROP";
  const stage: StorageStage | undefined =
    view === "ALL" || view === "DRONE_DROP" || view === "UNPAID" ? undefined : view;
  const list = useSearchAdminOrdersQuery({
    page,
    size: pageSize,
    status: byReason ? undefined : [STORED_STATUS],
    storageReason: view === "ALL" ? ALL_STORAGE_REASONS : view === "DRONE_DROP" ? ["DRONE_DROP"] : undefined,
    type: filters.type.length > 0 ? filters.type : undefined,
    paymentStatus: view === "UNPAID" ? ["UNPAID"] : undefined,
    storageStage: stage ? [stage] : undefined,
    q: filters.q || undefined,
    sort: effectiveSort,
  });

  useEffect(() => {
    if (!legacySort && toReportError(list.error)?.code === "INVALID_SORT") setLegacySort(true);
  }, [legacySort, list.error]);

  // Thẻ thống kê chỉ cần tổng số dòng: hỏi trang 1 phần tử, không phụ thuộc bộ lọc đang chọn.
  const total = useSearchAdminOrdersQuery({ page: 0, size: 1, storageReason: ALL_STORAGE_REASONS });
  const dropAtHub = useSearchAdminOrdersQuery({ page: 0, size: 1, storageReason: ["DRONE_DROP"] });
  const unpaid = useSearchAdminOrdersQuery({
    page: 0,
    size: 1,
    status: [STORED_STATUS],
    paymentStatus: ["UNPAID"],
  });
  const awaiting = useSearchAdminOrdersQuery({
    page: 0,
    size: 1,
    status: [STORED_STATUS],
    storageStage: ["AWAITING_RETRIEVAL"],
  });
  const inTransit = useSearchAdminOrdersQuery({
    page: 0,
    size: 1,
    status: [STORED_STATUS],
    storageStage: ["IN_TRANSIT"],
  });
  const delivered = useSearchAdminOrdersQuery({
    page: 0,
    size: 1,
    status: [STORED_STATUS],
    storageStage: ["DELIVERED"],
  });
  const atCounter = useSearchAdminOrdersQuery({
    page: 0,
    size: 1,
    status: [STORED_STATUS],
    storageStage: ["IN_STORAGE"],
  });

  // Quy tắc "quá hạn bao nhiêu giờ thì dời vào kho" để giải thích trên đầu trang.
  const settings = useGetBusinessSettingsQuery("order");
  const releaseHours = useMemo(() => {
    const row = settings.data?.data?.find((s) => s.key === OrderSettingsKeys.OVERDUE_RELEASE_HOURS);
    const value = Number(row?.value ?? row?.defaultValue);
    return Number.isFinite(value) ? value : null;
  }, [settings.data]);

  const { refetch: refetchList } = list;
  const { refetch: refetchTotal } = total;
  const { refetch: refetchUnpaid } = unpaid;
  const { refetch: refetchAwaiting } = awaiting;
  const { refetch: refetchInTransit } = inTransit;
  const { refetch: refetchAtCounter } = atCounter;
  const { refetch: refetchDelivered } = delivered;
  const { refetch: refetchDropAtHub } = dropAtHub;

  // Phiếu "mang đồ quá hạn về kho" đang mở (KTV giữ việc, hạn, yêu cầu chuyển giao) theo mã đơn.
  const reports = useGetAllAdminReportsQuery(undefined, { pollingInterval: 30000 });
  const { refetch: refetchReports } = reports;
  const retrievalTickets = useMemo(() => {
    const map = new Map<number, LockerReportResponse>();
    for (const report of reports.data?.data ?? []) {
      if (report.ticketType === "STORAGE_RETRIEVAL" && report.orderId != null && OPEN_TICKET.has(report.status)) {
        map.set(report.orderId, report);
      }
    }
    return map;
  }, [reports.data]);
  const transferRequests = useMemo(
    () => [...retrievalTickets.values()].filter((report) => report.transferRequestedAt).length,
    [retrievalTickets],
  );
  const refetchAll = useCallback(() => {
    refetchList();
    refetchTotal();
    refetchUnpaid();
    refetchAwaiting();
    refetchInTransit();
    refetchAtCounter();
    refetchDelivered();
    refetchDropAtHub();
    refetchReports();
  }, [
    refetchList,
    refetchTotal,
    refetchUnpaid,
    refetchAwaiting,
    refetchInTransit,
    refetchAtCounter,
    refetchDelivered,
    refetchDropAtHub,
    refetchReports,
  ]);

  // Job quá hạn chạy mỗi giờ: đơn mới vào kho hoặc vừa trao trả thì làm mới ngay.
  const { subscribe } = useWebSocket({ autoConnect: true });
  useEffect(() => {
    if (!subscribe) return;
    const sub = subscribe<unknown>("/topic/orders", () => refetchAll());
    return () => sub?.unsubscribe();
  }, [subscribe, refetchAll]);

  const pageData = list.data?.data;
  const orders: AdminOrder[] = pageData?.content ?? [];

  return {
    orders,
    isLoading: list.isLoading,
    isFetching: list.isFetching,
    // Lỗi INVALID_SORT đang được tự xử lý bằng cách lùi về createdAt — không báo cho người dùng.
    error: toReportError(list.error)?.code === "INVALID_SORT" ? undefined : list.error,
    refetch: refetchAll,
    filters,
    setFilter,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages: pageData?.totalPages ?? 0,
    totalElements: pageData?.totalElements ?? 0,
    hasActiveFilters:
      filters.q !== "" ||
      filters.type.length > 0 ||
      filters.view !== "ALL" ||
      filters.sort !== DEFAULT_STORAGE_SORT,
    clearFilters,
    stats: {
      isLoading:
        total.isLoading ||
        unpaid.isLoading ||
        awaiting.isLoading ||
        inTransit.isLoading ||
        delivered.isLoading ||
        atCounter.isLoading ||
        dropAtHub.isLoading,
      total: total.data?.data?.totalElements ?? 0,
      dropAtHub: dropAtHub.data?.data?.totalElements ?? 0,
      unpaid: unpaid.data?.data?.totalElements ?? 0,
      awaiting: awaiting.data?.data?.totalElements ?? 0,
      inTransit: inTransit.data?.data?.totalElements ?? 0,
      atCounter: atCounter.data?.data?.totalElements ?? 0,
      delivered: delivered.data?.data?.totalElements ?? 0,
      transferRequests,
    },
    retrievalTickets,
    releaseHours,
  };
}

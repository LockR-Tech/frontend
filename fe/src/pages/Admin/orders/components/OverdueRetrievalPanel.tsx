import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Truck, UserRoundCog } from "lucide-react";
import { Card, CardContent } from "~/components/ui/card";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useSearchAdminOrdersQuery } from "@/stores/apis/admin/orders";
import { useGetAllAdminReportsQuery, type LockerReportResponse } from "@/stores/apis/admin/lockerOps";
import type { AdminOrder, StorageStage } from "~/types/admin/reporting";
import { StorageOrderTable } from "../../storage/components/StorageOrderTable";
import { ReceiveIntoStorageDialog } from "../../storage/components/ReceiveIntoStorageDialog";
import { StorageReassignDialog } from "../../storage/components/StorageReassignDialog";

/** Đơn quá hạn mà đồ CHƯA vào kho: chờ KTV lấy ra khỏi ô → KTV đang mang về → KTV báo đã cho vào kho. */
const PENDING_STAGES: StorageStage[] = ["AWAITING_RETRIEVAL", "IN_TRANSIT", "DELIVERED"];
const OPEN_TICKET = new Set(["OPEN", "IN_PROGRESS"]);
const PAGE_SIZE = 10;

/**
 * Trang Đơn hàng — đơn quá hạn lấy hàng đang chờ KTV tủ mang về kho (F2-G20). Đồ còn ở kiosk nên việc nằm ở đây,
 * không ở "Đồ lưu kho": admin chuyển giao KTV khác khi KTV xin chuyển giao / vắng, và xác nhận nhận vào kho khi KTV
 * báo đã cho vào kho — xác nhận xong đơn mới sang trang Đồ lưu kho. Tự làm mới khi đơn hoặc phiếu đổi.
 */
export function OverdueRetrievalPanel() {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [receiving, setReceiving] = useState<AdminOrder | null>(null);
  const [reassigning, setReassigning] = useState<LockerReportResponse | null>(null);

  const list = useSearchAdminOrdersQuery({
    page,
    size: pageSize,
    status: ["EXPIRED"],
    storageStage: PENDING_STAGES,
    sort: "pickupDeadline,desc",
  });
  const reports = useGetAllAdminReportsQuery(undefined, { pollingInterval: 30000 });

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

  const { refetch: refetchList } = list;
  const { refetch: refetchReports } = reports;
  const refetch = useCallback(() => {
    refetchList();
    refetchReports();
  }, [refetchList, refetchReports]);

  // Realtime: đơn đổi giai đoạn (KTV lấy hàng / cho vào kho) và phiếu đổi người (chuyển giao) đều làm mới ngay.
  const { subscribe } = useWebSocket({ autoConnect: true });
  useEffect(() => {
    if (!subscribe) return;
    const subOrders = subscribe<unknown>("/topic/orders", () => refetch());
    const subMaint = subscribe<{ entity?: string }>("/topic/staff/maintenance", (msg) => {
      if (!msg?.entity || msg.entity === "REPORT") refetch();
    });
    return () => {
      subOrders?.unsubscribe();
      subMaint?.unsubscribe();
    };
  }, [subscribe, refetch]);

  const data = list.data?.data;
  const total = data?.totalElements ?? 0;
  if (!list.isLoading && total === 0) return null;

  return (
    <Card className="border-0 shadow-sm" data-tour="orders-overdue-retrieval">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold">
              {t("admin.orders.overdueRetrieval.title", { count: total })}
            </h2>
            <p className="text-sm text-muted-foreground">{t("admin.orders.overdueRetrieval.description")}</p>
          </div>
        </div>

        {transferRequests > 0 && (
          <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            <UserRoundCog className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{t("admin.storage.transferBanner", { count: transferRequests })}</p>
          </div>
        )}

        <StorageOrderTable
          orders={data?.content ?? []}
          isLoading={list.isLoading}
          page={page}
          pageSize={pageSize}
          totalPages={data?.totalPages ?? 0}
          totalElements={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(0);
          }}
          // Đồ chưa vào kho thì chưa trao trả được — không có nút trao trả ở các giai đoạn này.
          onHandOver={() => undefined}
          onReceive={setReceiving}
          retrievalTickets={retrievalTickets}
          onReassign={setReassigning}
          onIncidentUpdated={refetch}
        />
      </CardContent>

      <ReceiveIntoStorageDialog order={receiving} onClose={() => setReceiving(null)} onDone={refetch} />
      <StorageReassignDialog ticket={reassigning} onClose={() => setReassigning(null)} onDone={refetch} />
    </Card>
  );
}

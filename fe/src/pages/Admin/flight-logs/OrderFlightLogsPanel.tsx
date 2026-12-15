import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { formatDateTime } from "~/lib/datetime";
import { useGetOrderFlightLogsQuery } from "~/stores/apis/admin/droneFlightLogs";
import { clock, endReasonLabel, endReasonTone, metersLabel, num } from "./format";

/**
 * F1-G29 — các chuyến bay trong hộp đen gắn với đơn này (Pi gửi sau khi hạ cánh, thường là chặng đi và chặng về).
 * Bấm một chuyến ⇒ trang chi tiết: dòng thời gian, phát lại đường bay, tải .tlog.
 */
export function OrderFlightLogsPanel({ orderId, inFlight }: { orderId: number; inFlight: boolean }) {
  const { t } = useTranslation();
  // Đang bay thì chuyến chưa gửi lên; hỏi lại mỗi phút để thấy chuyến vừa hạ cánh.
  const { data, isLoading, isError } = useGetOrderFlightLogsQuery(orderId, { pollingInterval: inFlight ? 60_000 : 0 });
  const flights = data?.data ?? [];

  if (isError) return <p className="text-xs text-red-700">{t("admin.flightLogs.loadFailed")}</p>;
  if (flights.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {isLoading ? t("admin.flightLogs.loading") : t("admin.flightLogs.order.empty")}
      </p>
    );
  }
  return (
    <ul className="divide-y rounded-lg border">
      {flights.map((flight) => (
        <li key={flight.id}>
          <Link
            to={`/admin/flight-logs/${flight.id}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm transition-colors hover:bg-muted/50"
          >
            <span className="font-medium">{formatDateTime(flight.armedAt ?? flight.startedAt)}</span>
            <span className="font-mono text-xs text-muted-foreground">{flight.droneCode}</span>
            <span className="font-mono text-xs tabular-nums">
              {clock(flight.airborneS ?? flight.durationS)} · {metersLabel(flight.distanceM)} · {num(flight.maxRelativeAltM, 1, " m")}
            </span>
            {flight.criticalCount > 0 && (
              <span className="rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-800">
                {t("admin.flightLogs.table.critical", { count: flight.criticalCount })}
              </span>
            )}
            {flight.warningCount > 0 && (
              <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                {t("admin.flightLogs.table.warnings", { count: flight.warningCount })}
              </span>
            )}
            <span className={`rounded-md border px-2 py-0.5 text-xs font-medium ${endReasonTone(flight.endReason)}`}>
              {endReasonLabel(flight.endReason)}
            </span>
            <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

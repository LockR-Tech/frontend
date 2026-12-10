import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createColumnHelper } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { Button } from "~/components/ui/button";
import { DataTable } from "~/components/shared/data-table";
import { MetaBadge, deliveryStageMeta } from "~/components/shared/reporting";
import { Coordinates } from "~/components/shared/Coordinates";
import { formatDateTime } from "~/lib/datetime";
import type { DroneFlightTrackPoint, DroneReturnView } from "~/stores/apis/admin/droneOrders";
import { RETURN_CONFIRMED, confirmedByKey, flightTrackRows, type FlightTrackRow } from "./flightTrackRows";

const column = createColumnHelper<FlightTrackRow>();

function downloadCsv(orderCode: string, rows: FlightTrackRow[], sourceLabel: (row: FlightTrackRow) => string) {
  const header = "recorded_at,stage,latitude,longitude,heading_deg,battery_percent,drone_code,source,confirmed_by";
  const lines = [...rows].reverse().map((r) =>
    [
      r.recordedAt,
      r.stage,
      r.latitude,
      r.longitude,
      r.headingDeg,
      r.batteryPercent,
      r.droneCode,
      r.source === RETURN_CONFIRMED ? `${RETURN_CONFIRMED}:${r.confirmSource ?? ""}` : r.source,
      r.source === RETURN_CONFIRMED ? sourceLabel(r) : null,
    ]
      .map((value) => (value == null ? "" : `"${String(value).replace(/"/g, '""')}"`))
      .join(","),
  );
  // BOM để Excel đọc đúng tiếng Việt ở cột người xác nhận.
  const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${orderCode}-duong-bay.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Nhật ký vị trí bay đã lưu: mỗi dòng là vị trí drone lúc đó, mới nhất trước.
 * F1-G25 — drone đã được xác nhận về trạm thì thêm mốc "Drone đã về trạm" (toạ độ trạm, pin lúc xác nhận); cột
 * Nguồn ghi đúng KTV / admin đã bấm, hoặc hệ thống tự xác nhận.
 */
export function DroneFlightTrackPanel({
  orderCode,
  points,
  isLoading,
  returnFlight,
  droneCode = null,
}: {
  orderCode: string;
  points: DroneFlightTrackPoint[];
  isLoading: boolean;
  returnFlight?: DroneReturnView | null;
  droneCode?: string | null;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const rows = flightTrackRows(points, returnFlight, droneCode);
  const hasReturnMark = rows.length > points.length;

  const sourceLabel = (row: FlightTrackRow) => {
    if (row.source === "DRONE") return t("admin.droneOrders.flightTrack.sourceDrone");
    if (row.source !== RETURN_CONFIRMED) return t("admin.droneOrders.flightTrack.sourceSimulated");
    const name =
      row.confirmedByName ??
      (row.confirmedByUserId != null ? `#${row.confirmedByUserId}` : t("admin.droneOrders.flightTrack.confirmedBy.unknownPerson"));
    return t(`admin.droneOrders.flightTrack.confirmedBy.${confirmedByKey(row.confirmSource)}`, { name });
  };

  const columns = [
    column.accessor("recordedAt", {
      header: t("admin.droneOrders.flightTrack.time"),
      cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{formatDateTime(row.original.recordedAt)}</span>,
    }),
    column.accessor("stage", {
      header: t("admin.droneOrders.flightTrack.stage"),
      cell: ({ row }) => <MetaBadge meta={deliveryStageMeta(row.original.stage)} hideIcon />,
    }),
    column.display({
      id: "coordinates",
      header: t("admin.droneOrders.flightTrack.coordinates"),
      // F1-G22 — mỗi điểm đường bay là vị trí drone ⇒ bản đồ hiện icon drone.
      cell: ({ row }) => <Coordinates lat={row.original.latitude} lng={row.original.longitude} marker="drone" />,
    }),
    // F1-G25 — bỏ cột độ cao và tốc độ: admin chỉ cần pin.
    column.accessor("batteryPercent", {
      header: t("admin.droneOrders.flightTrack.battery"),
      cell: ({ row }) => (row.original.batteryPercent == null ? "—" : `${row.original.batteryPercent}%`),
    }),
    column.accessor("source", {
      header: t("admin.droneOrders.flightTrack.source"),
      cell: ({ row }) =>
        row.original.source === RETURN_CONFIRMED ? (
          <span className="font-medium text-emerald-700 dark:text-emerald-400">{sourceLabel(row.original)}</span>
        ) : (
          sourceLabel(row.original)
        ),
    }),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {rows.length === 0
            ? t("admin.droneOrders.flightTrack.empty")
            : hasReturnMark
              ? t("admin.droneOrders.flightTrack.summaryWithReturn", { count: points.length })
              : t("admin.droneOrders.flightTrack.summary", { count: points.length })}
        </p>
        {rows.length > 0 && (
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => downloadCsv(orderCode, rows, sourceLabel)}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {t("admin.droneOrders.flightTrack.downloadCsv")}
          </Button>
        )}
      </div>
      {rows.length > 0 && (
        <DataTable
          columns={columns as never}
          data={rows.slice(page * pageSize, (page + 1) * pageSize)}
          isLoading={isLoading}
          serverPagination={{
            pageIndex: page,
            pageSize,
            pageCount: Math.max(1, Math.ceil(rows.length / pageSize)),
            totalRows: rows.length,
            onPageChange: setPage,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(0);
            },
          }}
        />
      )}
    </div>
  );
}
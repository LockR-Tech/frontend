import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertOctagon, AlertTriangle, ArrowUpToLine, BatteryMedium, Clock3, Drone as DroneIcon, FlaskConical, Info, RefreshCw, Route, Timer, Unlink } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "~/components/shared/page-header";
import { CardFilterChip } from "~/components/shared/card-filter-chip";
import { ReportStatCard } from "~/components/shared/reporting";
import { StandalonePagination } from "~/components/shared/data-table/DataTablePagination";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { formatDateTime } from "~/lib/datetime";
import { scrollToList } from "~/lib/scroll-to-list";
import {
  useCreateDemoFlightLogMutation,
  useGetFlightLogStatsQuery,
  useGetFlightLogsQuery,
  type DroneFlightLogItem,
  type FlightLogFilters,
} from "~/stores/apis/admin/droneFlightLogs";
import { END_REASONS, batteryRange, clock, endReasonLabel, endReasonTone, hoursLabel, metersLabel, num, sessionSource, sourceBadgeTone } from "./format";

const ALL = "ALL";

/** Thẻ đang lọc danh sách: bấm thẻ nào thì danh sách ra đúng những chuyến được đếm trong thẻ đó. */
type CardKey = "all" | "warnings" | "critical" | "unlinked";

const CARD_FILTER: Record<CardKey, Pick<FlightLogFilters, "severity" | "link">> = {
  all: {},
  warnings: { severity: "WARNING" },
  critical: { severity: "CRITICAL" },
  unlinked: { link: "UNLINKED" },
};

/**
 * F1-G29 — Hộp đen chuyến bay: mỗi lần drone arm → disarm, Pi trên drone ghi toàn bộ MAVLink (.tlog) và các sự
 * kiện (đổi chế độ, pin yếu, mất GPS, autopilot báo lỗi…), hạ cánh xong tự gửi lên. Trang này để tra lại chuyến bay
 * khi có sự cố: dòng thời gian, phát lại đường bay, tải file gốc mở bằng Mission Planner.
 */
export default function FlightLogsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const listRef = useRef<HTMLDivElement>(null);
  const [droneCode, setDroneCode] = useState(ALL);
  const [endReason, setEndReason] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [card, setCard] = useState<CardKey>("all");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  // Thẻ và danh sách dùng CHUNG bộ lọc drone / lý do kết thúc / ngày ⇒ số trên thẻ khớp số dòng khi bấm vào.
  const base = {
    droneCode: droneCode === ALL ? undefined : droneCode,
    endReason: endReason === ALL ? undefined : endReason,
    from: from || undefined,
    to: to || undefined,
  };
  const stats = useGetFlightLogStatsQuery(base, { pollingInterval: 60_000 });
  const list = useGetFlightLogsQuery({ ...base, ...CARD_FILTER[card], page, size }, { pollingInterval: 60_000 });
  const [createDemoFlightLog, { isLoading: creatingDemo }] = useCreateDemoFlightLogMutation();
  const s = stats.data?.data;

  const handleGenerateDemo = async (withIncident: boolean) => {
    try {
      const res = await createDemoFlightLog({
        droneCode: droneCode === ALL ? undefined : droneCode,
        withIncident,
      }).unwrap();
      toast.success(t("admin.flightLogs.source.demoCreated"));
      if (res.data?.flight?.id) {
        navigate(`/admin/flight-logs/${res.data.flight.id}`);
      }
    } catch (err: unknown) {
      const msg = (err as { data?: { message?: string } })?.data?.message;
      toast.error(msg || t("admin.flightLogs.source.demoFailed"));
    }
  };
  const result = list.data?.data;
  const rows = result?.content ?? [];

  const openCard = (key: CardKey) => {
    setCard(key);
    setPage(0);
    scrollToList(listRef.current);
  };
  const resetPage = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3" data-tour="blackbox-header">
        <PageHeader title={t("admin.flightLogs.title")} description={t("admin.flightLogs.description")} className="mb-0" />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={creatingDemo}
            onClick={() => handleGenerateDemo(false)}
          >
            <FlaskConical className="mr-1.5 h-3.5 w-3.5" />
            {t("admin.flightLogs.source.createDemoFlight")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={creatingDemo}
            onClick={() => handleGenerateDemo(true)}
          >
            <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-amber-600" />
            {t("admin.flightLogs.source.createDemoIncident")}
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t("admin.flightLogs.source.priorityBanner")}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-tour="blackbox-stats">
        <ReportStatCard
          label={t("admin.flightLogs.stats.flights")}
          value={s?.flights ?? 0}
          icon={DroneIcon}
          isLoading={stats.isLoading}
          onClick={() => openCard("all")}
        />
        <ReportStatCard
          label={t("admin.flightLogs.stats.airborne")}
          value={s ? hoursLabel(s.totalAirborneS) : "—"}
          icon={Clock3}
          isLoading={stats.isLoading}
          onClick={() => openCard("all")}
        />
        <ReportStatCard
          label={t("admin.flightLogs.stats.distance")}
          value={s ? metersLabel(s.totalDistanceM) : "—"}
          icon={Route}
          isLoading={stats.isLoading}
          onClick={() => openCard("all")}
        />
        <ReportStatCard
          label={t("admin.flightLogs.stats.withWarnings")}
          value={s?.withWarnings ?? 0}
          hint={t("admin.flightLogs.stats.withWarningsHint")}
          icon={AlertTriangle}
          isLoading={stats.isLoading}
          onClick={() => openCard("warnings")}
        />
        <ReportStatCard
          label={t("admin.flightLogs.stats.withCritical")}
          value={s?.withCritical ?? 0}
          icon={AlertOctagon}
          isLoading={stats.isLoading}
          onClick={() => openCard("critical")}
        />
        <ReportStatCard
          label={t("admin.flightLogs.stats.unlinked")}
          value={s?.unlinked ?? 0}
          hint={t("admin.flightLogs.stats.unlinkedHint")}
          icon={Unlink}
          isLoading={stats.isLoading}
          onClick={() => openCard("unlinked")}
        />
      </div>

      <div ref={listRef} className="scroll-mt-20 space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]" data-tour="blackbox-filters">
          <Select value={droneCode} onValueChange={resetPage(setDroneCode)}>
            <SelectTrigger className="h-9 text-sm" aria-label={t("admin.flightLogs.filters.drone")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("admin.flightLogs.filters.allDrones")}</SelectItem>
              {(s?.droneCodes ?? []).map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={endReason} onValueChange={resetPage(setEndReason)}>
            <SelectTrigger className="h-9 text-sm" aria-label={t("admin.flightLogs.filters.endReason")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("admin.flightLogs.filters.allEndReasons")}</SelectItem>
              {END_REASONS.map((code) => (
                <SelectItem key={code} value={code}>
                  {endReasonLabel(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            className="h-9"
            type="date"
            value={from}
            onChange={(e) => resetPage(setFrom)(e.target.value)}
            aria-label={t("admin.flightLogs.filters.from")}
            title={t("admin.flightLogs.filters.from")}
          />
          <Input
            className="h-9"
            type="date"
            value={to}
            onChange={(e) => resetPage(setTo)(e.target.value)}
            aria-label={t("admin.flightLogs.filters.to")}
            title={t("admin.flightLogs.filters.to")}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => {
              stats.refetch();
              list.refetch();
            }}
            disabled={list.isFetching}
            aria-label={t("admin.flightLogs.refresh")}
          >
            <RefreshCw className={`h-4 w-4 ${list.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>

        {card !== "all" && (
          <CardFilterChip
            label={t(`admin.flightLogs.stats.${card === "warnings" ? "withWarnings" : card === "critical" ? "withCritical" : "unlinked"}`)}
            count={result?.totalElements ?? 0}
            onClear={() => {
              setCard("all");
              setPage(0);
            }}
          />
        )}

        <div className="overflow-x-auto rounded-lg border" data-tour="blackbox-table">
          <Table>
            <TableHeader>
              <TableRow>
                {/* 6 cột gộp để vừa màn hình laptop, không phải kéo ngang: thông số bay gộp một ô hai dòng. */}
                <TableHead>{t("admin.flightLogs.table.armedAt")}</TableHead>
                <TableHead>{t("admin.flightLogs.table.drone")}</TableHead>
                <TableHead>{t("admin.flightLogs.table.order")}</TableHead>
                <TableHead>{t("admin.flightLogs.table.stats")}</TableHead>
                <TableHead>{t("admin.flightLogs.table.events")}</TableHead>
                <TableHead>{t("admin.flightLogs.table.endReason")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-red-700">
                    {t("admin.flightLogs.loadFailed")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    {list.isFetching ? t("admin.flightLogs.loading") : t("admin.flightLogs.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row, i) => (
                  <FlightRow
                    key={row.id}
                    row={row}
                    first={i === 0}
                    onOpen={() => navigate(`/admin/flight-logs/${row.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {result && result.totalElements > 0 ? (
          <StandalonePagination
            pageIndex={result.page}
            pageSize={result.size}
            pageCount={result.totalPages}
            totalRows={result.totalElements}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setSize(next);
              setPage(0);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function FlightRow({ row, first, onOpen }: { row: DroneFlightLogItem; first: boolean; onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <TableRow className="cursor-pointer" onClick={onOpen}>
      <TableCell className="text-sm">
        <Link
          to={`/admin/flight-logs/${row.id}`}
          className="font-medium text-primary hover:underline"
          onClick={(e) => e.stopPropagation()}
          data-tour={first ? "blackbox-first-flight" : undefined}
        >
          {formatDateTime(row.armedAt ?? row.startedAt)}
        </Link>
      </TableCell>
      <TableCell className="font-mono text-xs">
        {(() => {
          const src = sessionSource(row.sessionId);
          const labelKey =
            src === "DEMO"
              ? "admin.flightLogs.source.demo"
              : src === "LIVE_TELEMETRY"
                ? "admin.flightLogs.source.liveTelemetry"
                : "admin.flightLogs.source.real";
          return (
            <span className="inline-flex flex-col items-start gap-1">
              <span>{row.droneCode}</span>
              <span className={`rounded border px-1.5 py-0.5 font-sans text-[10px] font-medium ${sourceBadgeTone(src)}`}>
                {t(labelKey)}
              </span>
            </span>
          );
        })()}
      </TableCell>
      <TableCell className="text-sm break-all">
        {row.orderId ? (
          <Link
            className="text-primary hover:underline"
            to={`/admin/drone-orders/${row.orderId}`}
            onClick={(e) => e.stopPropagation()}
          >
            {row.orderCode ?? `#${row.orderId}`}
          </Link>
        ) : (
          <span className="text-muted-foreground">{t("admin.flightLogs.noOrder")}</span>
        )}
      </TableCell>
      <TableCell className="font-mono text-xs tabular-nums">
        <div className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 w-max">
          <span className="inline-flex items-center gap-1 whitespace-nowrap" title={t("admin.flightLogs.table.airborne")}>
            <Timer className="h-3 w-3 text-muted-foreground" />
            {clock(row.airborneS ?? row.durationS)}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap" title={t("admin.flightLogs.table.distance")}>
            <Route className="h-3 w-3 text-muted-foreground" />
            {metersLabel(row.distanceM)}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap" title={t("admin.flightLogs.table.maxAlt")}>
            <ArrowUpToLine className="h-3 w-3 text-muted-foreground" />
            {num(row.maxRelativeAltM, 1, " m")}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap" title={t("admin.flightLogs.table.battery")}>
            <BatteryMedium className="h-3 w-3 text-muted-foreground" />
            {batteryRange(row.batteryStartPercent, row.batteryEndPercent) ?? "—"}
          </span>
        </div>
      </TableCell>
      <TableCell className="text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-muted-foreground">{row.eventCount}</span>
          {row.warningCount > 0 && (
            <span className="whitespace-nowrap rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
              {t("admin.flightLogs.table.warnings", { count: row.warningCount })}
            </span>
          )}
          {row.criticalCount > 0 && (
            <span className="whitespace-nowrap rounded border border-red-300 bg-red-50 px-1.5 py-0.5 font-medium text-red-800">
              {t("admin.flightLogs.table.critical", { count: row.criticalCount })}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell>
        <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${endReasonTone(row.endReason)}`}>
          {endReasonLabel(row.endReason)}
        </span>
      </TableCell>
    </TableRow>
  );
}

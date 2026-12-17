import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowLeft, Download, Pause, Play, SkipBack } from "lucide-react";
import { AppLoading } from "~/components/ui/app-loading";
import { LabelValue } from "~/components/shared/reporting";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Slider } from "~/components/ui/slider";
import { formatDateTime, formatTime } from "~/lib/datetime";
import {
  useDownloadFlightLogFileMutation,
  useGetFlightLogQuery,
  useGetFlightLogTrackQuery,
  type DroneFlightLogDetail,
  type DroneFlightLogEvent,
  type DroneFlightLogTrackPoint,
  type FlightLogFileKind,
} from "~/stores/apis/admin/droneFlightLogs";
import { FlightReplayMap, type MapEventMark } from "./FlightReplayMap";
import {
  batteryRange,
  bytesLabel,
  clock,
  endReasonLabel,
  endReasonTone,
  epochMs,
  eventTypeLabel,
  metersLabel,
  missionLinkLabel,
  num,
  sessionSource,
  severityDot,
  severityLabel,
  severityTone,
  sinceArm,
  sourceBadgeTone,
} from "./format";
import { TelemetryGroupsPanel } from "./TelemetryGroupsPanel";

const SPEEDS = [1, 5, 20, 60];
const TICK_MS = 100;

/** Điểm cuối cùng có thời điểm ≤ `at` (track đã xếp theo thời gian). */
function indexAt(times: number[], at: number): number {
  let lo = 0;
  let hi = times.length - 1;
  if (hi < 0 || at <= times[0]) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export default function FlightLogDetailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { flightLogId } = useParams();
  const id = Number(flightLogId);
  const valid = Number.isSafeInteger(id) && id > 0;

  return (
    <div className="space-y-4 pb-6">
      <Button variant="ghost" className="-ml-2" onClick={() => navigate("/admin/flight-logs")}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        {t("admin.flightLogs.detail.back")}
      </Button>
      {valid ? (
        <FlightLogDetailContent id={id} />
      ) : (
        <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("admin.flightLogs.detail.invalidId")}
        </div>
      )}
    </div>
  );
}

function FlightLogDetailContent({ id }: { id: number }) {
  const { t } = useTranslation();
  const detailQuery = useGetFlightLogQuery(id);
  const trackQuery = useGetFlightLogTrackQuery(id);
  const detail = detailQuery.data?.data;
  const track = useMemo(() => trackQuery.data?.data ?? [], [trackQuery.data]);

  if (!detail) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        {detailQuery.isLoading ? <AppLoading size={96} /> : t("admin.flightLogs.detail.loadFailed")}
      </div>
    );
  }
  return <FlightLogView detail={detail} track={track} trackLoading={trackQuery.isLoading} />;
}

function FlightLogView({
  detail,
  track,
  trackLoading,
}: {
  detail: DroneFlightLogDetail;
  track: DroneFlightLogTrackPoint[];
  trackLoading: boolean;
}) {
  const { t } = useTranslation();
  const flight = detail.flight;
  const origin = epochMs(flight.armedAt) ?? epochMs(flight.startedAt);
  const times = useMemo(() => track.map((p) => epochMs(p.at) ?? 0), [track]);
  const first = times[0] ?? 0;
  const last = times[times.length - 1] ?? 0;

  // Phát lại: con trỏ thời gian (ms UTC) chạy theo tốc độ chọn; điểm đang xem là điểm cuối cùng trước con trỏ.
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const at = cursor ?? first;
  const index = indexAt(times, at);
  const current = track[index];

  useEffect(() => {
    if (!playing || times.length === 0) return;
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const next = (prev ?? first) + TICK_MS * speed;
        if (next >= last) {
          setPlaying(false);
          return last;
        }
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing, speed, first, last, times.length]);

  // Sự kiện cảnh báo / nghiêm trọng đặt lên bản đồ ở vị trí drone lúc xảy ra.
  const marks = useMemo<MapEventMark[]>(() => {
    if (track.length === 0) return [];
    return detail.events
      .filter((e) => e.severity !== "INFO")
      .map((e) => {
        const p = track[indexAt(times, epochMs(e.occurredAt) ?? 0)];
        return { id: e.id, lat: p.lat, lng: p.lng, severity: e.severity, label: e.message ?? eventTypeLabel(e.type) };
      });
  }, [detail.events, track, times]);

  const [selected, setSelected] = useState<number | null>(null);
  const eventRefs = useRef(new Map<number, HTMLLIElement>());
  const seekToEvent = useCallback(
    (event: DroneFlightLogEvent) => {
      const ms = epochMs(event.occurredAt);
      setSelected(event.id);
      setPlaying(false);
      if (ms != null && times.length > 0) setCursor(Math.min(Math.max(ms, first), last));
    },
    [times.length, first, last],
  );
  const selectMark = useCallback(
    (eventId: number) => {
      const event = detail.events.find((e) => e.id === eventId);
      if (!event) return;
      seekToEvent(event);
      eventRefs.current.get(eventId)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    [detail.events, seekToEvent],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" data-tour="blackbox-detail-title">
        <h2 className="text-lg font-semibold">
          {t("admin.flightLogs.detail.title", { drone: flight.droneCode, time: formatDateTime(flight.armedAt ?? flight.startedAt) })}
        </h2>
        <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${endReasonTone(flight.endReason)}`}>
          {endReasonLabel(flight.endReason)}
        </span>
        {(() => {
          const src = sessionSource(flight.sessionId);
          const labelKey =
            src === "DEMO"
              ? "admin.flightLogs.source.demo"
              : src === "LIVE_TELEMETRY"
                ? "admin.flightLogs.source.liveTelemetry"
                : "admin.flightLogs.source.real";
          return (
            <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${sourceBadgeTone(src)}`}>
              {t(labelKey)}
            </span>
          );
        })()}
        {flight.criticalCount > 0 && (
          <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${severityTone("CRITICAL")}`}>
            {t("admin.flightLogs.table.critical", { count: flight.criticalCount })}
          </span>
        )}
        {flight.warningCount > 0 && (
          <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${severityTone("WARNING")}`}>
            {t("admin.flightLogs.table.warnings", { count: flight.warningCount })}
          </span>
        )}
      </div>
      {flight.endReason !== "DISARMED" && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {t(`admin.flightLogs.detail.endHint.${flight.endReason}`, { defaultValue: t("admin.flightLogs.detail.endHint.other") })}
        </p>
      )}

      <Card data-tour="blackbox-detail-summary">
        <CardContent className="grid grid-cols-2 gap-x-6 gap-y-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
          <LabelValue label={t("admin.flightLogs.detail.drone")} mono>{flight.droneCode}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.order")}>
            {flight.orderId ? (
              <span>
                <Link className="text-primary hover:underline" to={`/admin/drone-orders/${flight.orderId}`}>
                  {flight.orderCode ?? `#${flight.orderId}`}
                </Link>
                <span className="block text-[11px] font-normal text-muted-foreground">{missionLinkLabel(flight.missionLink)}</span>
              </span>
            ) : (
              t("admin.flightLogs.noOrder")
            )}
          </LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.armedAt")}>{flight.armedAt ? formatDateTime(flight.armedAt) : null}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.disarmedAt")}>
            {flight.disarmedAt ? formatDateTime(flight.disarmedAt) : null}
          </LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.airborne")}>{clock(flight.airborneS)}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.duration")}>{clock(flight.durationS)}</LabelValue>

          <LabelValue label={t("admin.flightLogs.detail.distance")}>{metersLabel(flight.distanceM)}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.maxAlt")}>{num(flight.maxRelativeAltM, 1, " m")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.maxSpeed")}>{num(flight.maxGroundSpeedMs, 1, " m/s")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.maxClimb")}>{num(detail.maxClimbMs, 1, " m/s")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.maxTilt")}>{num(flight.maxTiltDeg, 0, "°")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.minSatellites")}>{detail.minSatellites}</LabelValue>

          <LabelValue label={t("admin.flightLogs.detail.battery")}>
            {batteryRange(flight.batteryStartPercent, flight.batteryEndPercent)}
          </LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.batteryMin")}>
            {flight.batteryMinPercent != null ? `${flight.batteryMinPercent}%` : null}
          </LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.voltageMin")}>{num(detail.voltageMinV, 2, " V")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.currentMax")}>{num(detail.currentMaxA, 1, " A")}</LabelValue>
          <LabelValue label={t("admin.flightLogs.detail.modes")} className="col-span-2">
            {flight.modes.length > 0 ? flight.modes.join(" → ") : null}
          </LabelValue>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="space-y-3" data-tour="blackbox-detail-replay">
          <h3 className="text-sm font-semibold">{t("admin.flightLogs.detail.replay")}</h3>
          {trackLoading ? (
            <div className="flex h-72 items-center justify-center rounded-lg border">
              <AppLoading size={64} />
            </div>
          ) : (
            <FlightReplayMap track={track} index={index} marks={marks} onSelectMark={selectMark} />
          )}
          {track.length > 1 && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  className="h-8"
                  onClick={() => {
                    if (at >= last) setCursor(first);
                    setPlaying((value) => !value);
                  }}
                  aria-label={playing ? t("admin.flightLogs.detail.pause") : t("admin.flightLogs.detail.play")}
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => {
                    setPlaying(false);
                    setCursor(first);
                  }}
                  aria-label={t("admin.flightLogs.detail.restart")}
                >
                  <SkipBack className="h-4 w-4" />
                </Button>
                <Select value={String(speed)} onValueChange={(value) => setSpeed(Number(value))}>
                  <SelectTrigger className="h-8 w-20 text-xs" aria-label={t("admin.flightLogs.detail.speed")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SPEEDS.map((value) => (
                      <SelectItem key={value} value={String(value)}>
                        {value}×
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                  {formatTime(current.at)} · {sinceArm(current.at, origin)}
                </span>
              </div>
              <Slider
                value={[at]}
                min={first}
                max={last}
                step={1000}
                onValueChange={([value]) => {
                  setPlaying(false);
                  setCursor(value);
                }}
                aria-label={t("admin.flightLogs.detail.timeline")}
              />
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                <LabelValue label={t("admin.flightLogs.detail.alt")}>{num(current.altM, 1, " m")}</LabelValue>
                <LabelValue label={t("admin.flightLogs.detail.speedNow")}>{num(current.speedMs, 1, " m/s")}</LabelValue>
                <LabelValue label={t("admin.flightLogs.detail.heading")}>{num(current.headingDeg, 0, "°")}</LabelValue>
                <LabelValue label={t("admin.flightLogs.detail.batteryNow")}>
                  {current.battery != null ? `${current.battery}%` : null}
                </LabelValue>
                <LabelValue label={t("admin.flightLogs.detail.mode")}>{current.mode}</LabelValue>
                <LabelValue label={t("admin.flightLogs.detail.landed")}>
                  {current.landed ? t(`admin.flightLogs.landed.${current.landed}`, { defaultValue: current.landed }) : null}
                </LabelValue>
              </div>
            </div>
          )}
        </section>

        <section className="space-y-3" data-tour="blackbox-detail-events">
          <h3 className="text-sm font-semibold">
            {t("admin.flightLogs.detail.events", { count: detail.events.length })}
          </h3>
          {detail.events.length === 0 ? (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">{t("admin.flightLogs.detail.noEvents")}</p>
          ) : (
            <ol className="max-h-[36rem] space-y-1 overflow-y-auto rounded-lg border p-2">
              {detail.events.map((event) => (
                <li
                  key={event.id}
                  ref={(el) => {
                    if (el) eventRefs.current.set(event.id, el);
                    else eventRefs.current.delete(event.id);
                  }}
                >
                  <button
                    type="button"
                    onClick={() => seekToEvent(event)}
                    className={`flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60 ${
                      selected === event.id ? "bg-muted" : ""
                    }`}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${severityDot(event.severity)}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {formatTime(event.occurredAt)} · {sinceArm(event.occurredAt, origin)}
                        </span>
                        <span className="text-xs font-medium">{eventTypeLabel(event.type)}</span>
                        {event.severity !== "INFO" && (
                          <span className={`rounded border px-1 text-[10px] font-semibold ${severityTone(event.severity)}`}>
                            {severityLabel(event.severity)}
                          </span>
                        )}
                      </span>
                      {event.message && <span className="block break-words">{event.message}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {current && <TelemetryGroupsPanel current={current} detail={detail} />}

      <FilesCard detail={detail} />
    </div>
  );
}

/** File gốc Pi gửi lên — tải qua fetch có token admin, máy chủ giải nén sẵn. */
function FilesCard({ detail }: { detail: DroneFlightLogDetail }) {
  const { t } = useTranslation();
  const [download, { isLoading }] = useDownloadFlightLogFileMutation();
  const [busy, setBusy] = useState<FlightLogFileKind | null>(null);
  const flight = detail.flight;
  const base = `${flight.droneCode}_${flight.sessionId}`;
  const files: { kind: FlightLogFileKind; name: string; size: string; sha: string }[] = [
    { kind: "tlog", name: `${base}.tlog`, size: bytesLabel(detail.tlogRawBytes ?? flight.tlogBytes), sha: detail.tlogSha256 },
    { kind: "events", name: `${base}.events.jsonl`, size: t("admin.flightLogs.files.eventsSize", { count: flight.eventCount }), sha: detail.eventsSha256 },
    { kind: "track", name: `${base}.track.jsonl`, size: t("admin.flightLogs.files.trackSize", { count: detail.trackPoints ?? 0 }), sha: detail.trackSha256 },
  ];

  const save = async (kind: FlightLogFileKind, name: string) => {
    setBusy(kind);
    try {
      const url = await download({ id: flight.id, kind }).unwrap();
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t("admin.flightLogs.files.failed"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card data-tour="blackbox-detail-files">
      <CardContent className="space-y-3 p-5">
        <div>
          <p className="font-semibold">{t("admin.flightLogs.files.title")}</p>
          <p className="text-xs text-muted-foreground">{t("admin.flightLogs.files.hint")}</p>
        </div>
        <div className="divide-y rounded-lg border">
          {files.map((file) => (
            <div key={file.kind} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t(`admin.flightLogs.files.${file.kind}`)}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground" title={`SHA-256 (gzip): ${file.sha}`}>
                  {file.name} · {file.size}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={isLoading}
                onClick={() => save(file.kind, file.name)}
              >
                <Download className={`mr-1.5 h-3.5 w-3.5 ${busy === file.kind ? "animate-pulse" : ""}`} />
                {t("admin.flightLogs.files.download")}
              </Button>
            </div>
          ))}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          {t("admin.flightLogs.files.meta", {
            session: flight.sessionId,
            messages: detail.messageCount ?? 0,
            uploaded: formatDateTime(flight.uploadedAt),
          })}
        </p>
      </CardContent>
    </Card>
  );
}

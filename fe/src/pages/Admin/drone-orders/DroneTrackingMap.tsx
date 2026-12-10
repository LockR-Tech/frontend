import { useEffect, useMemo, useState } from "react";
import { BaseTileLayer } from "~/components/shared/map/BaseTileLayer";
import { MapExpandButton } from "~/components/shared/map/MapExpandButton";
import { droneIconSvg } from "~/components/shared/map/droneIconSvg";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, Polyline, Tooltip } from "react-leaflet";
import { useTranslation } from "react-i18next";
import { deliveryStageMeta } from "~/components/shared/reporting";
import { formatTime } from "~/lib/datetime";
import type { DroneOrderTracking } from "~/stores/apis/admin/droneOrders";
import { bearing, distanceKm, durationLabel, kmLabel, stageProgress } from "./journey";
import { isDroneInFlight, isDroneReturning, usableLivePosition, type PositionSnapshot } from "./livePosition";

function pointIcon(label: string, color: string) {
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.3);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:13px">${label}</div>`,
  });
}

/** Mũi nhọn ở đầu marker: icon drone đối xứng nên tự nó không chỉ được hướng bay. */
const headingNose = (color: string) =>
  `<svg width="14" height="9" viewBox="0 0 14 9" style="position:absolute;top:-9px;left:50%;margin-left:-7px;overflow:visible"><path d="M7 0 14 9H0Z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`;

/** Drone đang bay: xanh đậm khi có vị trí trực tiếp, xám khi ước tính; chặng bay về trạm tô cam. */
function droneIcon(heading: number, live: boolean, returning = false) {
  const color = returning ? (live ? "#d97706" : "#f59e0b") : live ? "#0a2342" : "#64748b";
  return L.divIcon({
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div style="width:36px;height:36px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);position:relative;display:flex;align-items:center;justify-content:center;transform:rotate(${heading}deg)">${headingNose(color)}${droneIconSvg(20, "#fff")}</div>`,
  });
}

/** F1-G21 — drone đã về trạm: đậu cạnh tủ gửi, không có mũi hướng bay. */
const PARKED_ICON = L.divIcon({
  className: "",
  iconSize: [30, 30],
  iconAnchor: [-2, 30],
  html: `<div style="width:30px;height:30px;border-radius:9999px;background:#475569;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">${droneIconSvg(16, "#fff")}</div>`,
});

const SOURCE_ICON = pointIcon("A", "#0f766e");
const DESTINATION_ICON = pointIcon("B", "#0a2342");
const STATION_ICON = pointIcon("T", "#b45309");

function crashIcon() {
  return L.divIcon({
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: '<div style="width:36px;height:36px;border-radius:9999px;background:#dc2626;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(220,38,38,.5);display:flex;align-items:center;justify-content:center;color:#fff"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></div>',
  });
}
const CRASH_ICON = crashIcon();

/**
 * Bản đồ hành trình trong dialog admin: tủ gửi A, tủ nhận B, lộ trình dự kiến, đoạn
 * đã bay và vị trí drone. Đơn đang bay thì nghe vị trí trực tiếp qua STOMP; chưa có
 * snapshot nào (vd drone thật chưa có telemetry) thì đặt drone theo chặng hiện tại.
 * F1-G21 — thả hàng xong drone bay về trạm (nét cam B → trạm, vị trí trực tiếp hoặc ước
 * theo thời gian từ API); KTV/admin xác nhận về thì drone đậu ở trạm.
 */
export function DroneTrackingMap({
  order,
  live,
  track = [],
}: {
  order: DroneOrderTracking;
  /** Đường bay đã lưu (cũ → mới); có từ 2 điểm thì vẽ đúng đường drone đã đi. */
  track?: [number, number][];
  /** Bản tin vị trí trực tiếp — trang cha nghe một lần (`useLivePosition`) rồi chia cho bản đồ và ô toạ độ. */
  live: PositionSnapshot | null;
}) {
  const { t } = useTranslation();
  // F1-G22 — bản tin cũ / sai chặng (vd bản tin cuối của chặng đi khi drone đã bay về) không được giữ drone đứng im.
  live = usableLivePosition(order, live);
  const source = order.sourceLocker;
  const destination = order.destinationLocker;
  const inFlight = isDroneInFlight(order);
  const [, tick] = useState(0);
  // Xem toàn màn hình như nút ⤢ trên app: khung bản đồ phủ cả cửa sổ, Esc hoặc bấm lại để thu nhỏ.
  const [expanded, setExpanded] = useState(false);

  // Đồng hồ đếm ngược ETA chạy theo giây giữa hai snapshot.
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [live]);

  const a = source?.latitude != null && source.longitude != null
    ? ([source.latitude, source.longitude] as [number, number])
    : null;
  const b = destination?.latitude != null && destination.longitude != null
    ? ([destination.latitude, destination.longitude] as [number, number])
    : null;
  // F1-G21 — chặng bay về: điểm cuối là trạm về (thường chính là tủ gửi A).
  const returnFlight = order.returnFlight ?? null;
  const returning = isDroneReturning(order);
  const returned = returnFlight?.status === "RETURNED";
  // F1-G22 — quá hạn chưa ai xác nhận về: drone đã chuyển "Gặp sự cố", vị trí chỉ là ước tính.
  const overdue = returnFlight?.status === "OVERDUE";
  const station = returnFlight?.stationLatitude != null && returnFlight.stationLongitude != null
    ? ([returnFlight.stationLatitude, returnFlight.stationLongitude] as [number, number])
    : a;
  const separateStation = Boolean(
    station && a && (Math.abs(station[0] - a[0]) > 1e-6 || Math.abs(station[1] - a[1]) > 1e-6),
  );

  const bounds = useMemo(
    () => (a && b ? L.latLngBounds(station ? [a, b, station] : [a, b]).pad(0.3) : null),
    [a?.[0], a?.[1], b?.[0], b?.[1], station?.[0], station?.[1]],
  );

  if (!a || !b || !bounds) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("admin.droneOrders.map.noCoordinates")}
      </p>
    );
  }

  const isDrop = order.deliveryStage === "DROP_REPORTED" || order.missionStatus === "DROP_REPORTED";
  const dropProgress = isDrop ? (stageProgress(order.failedStage ?? "EN_ROUTE") ?? 0.5) : null;
  const dropPoint = isDrop && a && b
    ? ([a[0] + (b[0] - a[0]) * dropProgress, a[1] + (b[1] - a[1]) * dropProgress] as [number, number])
    : null;

  const progress = inFlight ? stageProgress(order.deliveryStage) : null;
  const delivered = ["READY_FOR_PICKUP"].includes(order.deliveryStage ?? "")
    || order.status === "COMPLETED";
  const estimated = progress === null
    ? null
    : ([a[0] + (b[0] - a[0]) * progress, a[1] + (b[1] - a[1]) * progress] as [number, number]);
  // Vị trí theo API chi tiết (telemetry, hoặc ước theo thời gian khi drone đang bay về / đậu ở trạm).
  const reported = order.currentLatitude != null && order.currentLongitude != null
    ? ([order.currentLatitude, order.currentLongitude] as [number, number])
    : null;
  const backLeg = (returning || returned) && station !== null;
  const drone = live
    ? ([live.lat, live.lng] as [number, number])
    : isDrop
      ? dropPoint
      : returned && station
        ? station
        : returning
          ? (reported ?? b)
          // F1-G22 — đang bay đi: số API (telemetry / điểm nội suy DEMO) trước, ước theo chặng sau, khớp ô
          // "Vị trí drone hiện tại".
          : inFlight
            ? (reported ?? estimated)
            : estimated;
  // Đích của chặng hiện tại: đang bay về thì là trạm, còn lại là tủ nhận.
  const target = backLeg && station ? station : b;
  const heading = live?.heading ?? (backLeg && station
    ? bearing(b[0], b[1], station[0], station[1])
    : bearing(a[0], a[1], b[0], b[1]));
  const totalKm = distanceKm(a[0], a[1], b[0], b[1]);
  const remainingKm = isDrop || returned ? null : drone ? distanceKm(drone[0], drone[1], target[0], target[1]) : null;
  const eta = live ? arrival(live, remainingKm) : null;
  const stage = deliveryStageMeta(order.deliveryStage);
  const stageLabel = isDrop
    ? t("shared.reportMeta.deliveryStage.dropReported")
    : overdue
      ? t("admin.droneOrders.map.overdueStage")
      : returning
      ? t("admin.droneOrders.map.returningStage")
      : returned
        ? t("admin.droneOrders.map.returnedStage")
        : stage.label;
  const droneTooltip = returned
    ? t("admin.droneOrders.map.parkedAtStation", { name: returnFlight?.stationName ?? source?.name ?? "" })
    : live
      ? t("admin.droneOrders.map.livePosition")
      : overdue
        ? t("admin.droneOrders.map.overdueEstimated")
        : returning
          ? t("admin.droneOrders.map.returnEstimated")
          : inFlight && reported
            ? t("admin.droneOrders.map.reportedPosition")
            : t("admin.droneOrders.map.estimatedPosition");

  return (
    <div className="space-y-3">
      <div
        className={
          expanded
            ? "fixed inset-0 z-[60] isolate overflow-hidden bg-background"
            : "relative isolate z-0 h-72 overflow-hidden rounded-lg border"
        }
      >
        <MapContainer
          key={order.orderId}
          bounds={bounds}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <BaseTileLayer />
          <MapExpandButton expanded={expanded} onToggle={() => setExpanded((value) => !value)} />
          <Polyline positions={[a, b]} pathOptions={{ color: "#94a3b8", weight: 3, dashArray: "8 6" }} />
          {isDrop && dropPoint ? (
            <Polyline positions={[a, dropPoint]} pathOptions={{ color: "#dc2626", weight: 4 }} />
          ) : backLeg ? (
            <Polyline positions={[a, b]} pathOptions={{ color: "#1e5a8a", weight: 4 }} />
          ) : (drone || delivered) ? (
            <Polyline positions={[a, drone ?? b]} pathOptions={{ color: "#1e5a8a", weight: 4 }} />
          ) : null}
          {backLeg && station && (
            <>
              <Polyline positions={[b, station]} pathOptions={{ color: "#f59e0b", weight: 3, dashArray: "6 6" }} />
              {drone && (
                <Polyline positions={[b, drone]} pathOptions={{ color: "#d97706", weight: 4 }} />
              )}
            </>
          )}
          {track.length >= 2 && (
            <Polyline positions={track} pathOptions={{ color: "#16a34a", weight: 3 }} />
          )}
          <Marker position={a} icon={SOURCE_ICON}>
            <Tooltip direction="top">
              {t("admin.droneOrders.map.sourceTooltip", { name: source?.name ?? source?.code ?? "" })}
            </Tooltip>
          </Marker>
          <Marker position={b} icon={DESTINATION_ICON}>
            <Tooltip direction="top">
              {t("admin.droneOrders.map.destinationTooltip", {
                name: destination?.name ?? destination?.code ?? "",
              })}
            </Tooltip>
          </Marker>
          {separateStation && station && (
            <Marker position={station} icon={STATION_ICON}>
              <Tooltip direction="top">
                {t("admin.droneOrders.map.stationTooltip", { name: returnFlight?.stationName ?? "" })}
              </Tooltip>
            </Marker>
          )}
          {isDrop && dropPoint ? (
            <Marker position={dropPoint} icon={CRASH_ICON}>
              <Tooltip direction="top">
                {order.droneCode ?? "Drone"} ·{" "}
                {t("admin.droneOrders.page.map.dropPointTooltip", {
                  lat: dropPoint[0].toFixed(5),
                  lon: dropPoint[1].toFixed(5),
                })}
              </Tooltip>
            </Marker>
          ) : drone ? (
            <Marker
              position={drone}
              icon={returned ? PARKED_ICON : droneIcon(heading, Boolean(live), returning)}
              zIndexOffset={1000}
            >
              <Tooltip direction="top">
                {order.droneCode ?? "Drone"} · {droneTooltip}
              </Tooltip>
            </Marker>
          ) : null}
        </MapContainer>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label={t("admin.droneOrders.map.currentStage")} value={stageLabel} />
        <Metric label={t("admin.droneOrders.map.distanceAB")} value={kmLabel(totalKm)} />
        <Metric
          label={returning ? t("admin.droneOrders.map.remainingToStation") : t("admin.droneOrders.map.remaining")}
          value={
            isDrop
              ? t("admin.droneOrders.page.map.stoppedByIncident")
              : returned
                ? t("admin.droneOrders.map.backAtStation")
                : remainingKm === null
                  ? (delivered ? t("admin.droneOrders.map.arrived") : "—")
                  : kmLabel(remainingKm)
          }
        />
        <Metric
          label={returning ? t("admin.droneOrders.map.returnDeadline") : t("admin.droneOrders.map.eta")}
          value={
            isDrop
              ? "—"
              : returning
                ? (returnFlight?.deadlineAt ? formatTime(returnFlight.deadlineAt) : "—")
              : eta
                ? t("admin.droneOrders.map.etaRemaining", {
                    time: formatTime(eta),
                    duration: durationLabel(eta.getTime() - Date.now()),
                  })
                : order.etaMinutes != null && inFlight
                  ? t("admin.droneOrders.map.etaApprox", { minutes: order.etaMinutes })
                  : "—"
          }
        />
      </div>
      {drone && (
        <p className="font-mono text-[11px] text-muted-foreground">
          {isDrop
            ? t("admin.droneOrders.page.map.dropCoordinates", {
                lat: drone[0].toFixed(6),
                lon: drone[1].toFixed(6),
              })
            : `${t("admin.droneOrders.map.coordinates", {
                lat: drone[0].toFixed(6),
                lon: drone[1].toFixed(6),
              })} · ${live
                ? t("admin.droneOrders.map.coordsLive")
                : returned
                  ? t("admin.droneOrders.map.coordsParked")
                  : overdue
                    ? t("admin.droneOrders.map.coordsOverdue")
                    : returning
                      ? t("admin.droneOrders.map.coordsReturnEstimated")
                      : inFlight && reported
                        ? t("admin.droneOrders.map.coordsReported")
                        : t("admin.droneOrders.map.coordsEstimated")}`}
        </p>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold">{value}</p>
    </div>
  );
}

/** Giờ tới nơi: còn lại / tốc độ nếu có tốc độ, không thì ETA theo chặng của snapshot. */
function arrival(snapshot: PositionSnapshot, remainingKm: number | null): Date | null {
  const base = snapshot.ts ? snapshot.ts : Date.now();
  if (remainingKm !== null && snapshot.speed && snapshot.speed > 0.5) {
    return new Date(base + (remainingKm * 1000 * 1000) / snapshot.speed);
  }
  if (snapshot.etaMinutes != null) return new Date(base + snapshot.etaMinutes * 60_000);
  return null;
}


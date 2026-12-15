import { useMemo, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Marker, Polyline, Tooltip } from "react-leaflet";
import { useTranslation } from "react-i18next";
import { BaseTileLayer } from "~/components/shared/map/BaseTileLayer";
import { MapExpandButton } from "~/components/shared/map/MapExpandButton";
import { droneIconSvg } from "~/components/shared/map/droneIconSvg";
import type { DroneFlightLogTrackPoint } from "~/stores/apis/admin/droneFlightLogs";
import { severityLabel } from "./format";

function pointIcon(label: string, color: string) {
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.3);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:12px">${label}</div>`,
  });
}

const START_ICON = pointIcon("A", "#0f766e");
const END_ICON = pointIcon("B", "#0a2342");

/** Drone ở thời điểm đang phát: mũi nhọn chỉ hướng mũi máy bay (heading la bàn). */
function droneIcon(heading: number | null, airborne: boolean) {
  const color = airborne ? "#1e5a8a" : "#475569";
  const nose =
    heading == null
      ? ""
      : `<svg width="14" height="9" viewBox="0 0 14 9" style="position:absolute;top:-9px;left:50%;margin-left:-7px;overflow:visible"><path d="M7 0 14 9H0Z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`;
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="width:34px;height:34px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);position:relative;display:flex;align-items:center;justify-content:center;transform:rotate(${heading ?? 0}deg)">${nose}${droneIconSvg(18, "#fff")}</div>`,
  });
}

export interface MapEventMark {
  id: number;
  lat: number;
  lng: number;
  severity: string;
  label: string;
}

/**
 * Đường bay của một chuyến (mỗi giây một điểm từ Pi): xám là cả chuyến, xanh là đoạn đã phát tới, drone ở điểm
 * đang phát. Sự kiện cảnh báo / nghiêm trọng chấm lên đúng vị trí drone lúc xảy ra.
 */
export function FlightReplayMap({
  track,
  index,
  marks,
  onSelectMark,
}: {
  track: DroneFlightLogTrackPoint[];
  index: number;
  marks: MapEventMark[];
  onSelectMark: (id: number) => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const path = useMemo(() => track.map((p) => [p.lat, p.lng] as [number, number]), [track]);
  const bounds = useMemo(() => (path.length > 0 ? L.latLngBounds(path).pad(0.2) : null), [path]);
  const current = track[Math.min(index, track.length - 1)];
  const airborne = current ? current.landed === "IN_AIR" || current.landed === "TAKEOFF" || current.landed === "LANDING" : false;
  const icon = useMemo(
    () => droneIcon(current?.headingDeg ?? null, airborne),
    // Làm tròn hướng để không tạo icon mới cho từng độ lệch nhỏ khi phát.
    [current ? Math.round((current.headingDeg ?? 0) / 5) : 0, current?.headingDeg == null, airborne],
  );

  if (!bounds || !current) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg border bg-muted/30 text-sm text-muted-foreground">
        {t("admin.flightLogs.detail.noTrack")}
      </div>
    );
  }

  return (
    <div
      className={
        expanded
          ? "fixed inset-0 z-[60] isolate overflow-hidden bg-background"
          : "relative isolate z-0 h-[26rem] overflow-hidden rounded-lg border"
      }
    >
      <MapContainer bounds={bounds} scrollWheelZoom={false} className="h-full w-full">
        <BaseTileLayer />
        <MapExpandButton expanded={expanded} onToggle={() => setExpanded((value) => !value)} />
        <Polyline positions={path} pathOptions={{ color: "#94a3b8", weight: 3 }} />
        <Polyline positions={path.slice(0, index + 1)} pathOptions={{ color: "#1e5a8a", weight: 4 }} />
        <Marker position={path[0]} icon={START_ICON}>
          <Tooltip direction="top">{t("admin.flightLogs.detail.start")}</Tooltip>
        </Marker>
        <Marker position={path[path.length - 1]} icon={END_ICON}>
          <Tooltip direction="top">{t("admin.flightLogs.detail.end")}</Tooltip>
        </Marker>
        {marks.map((mark) => (
          <CircleMarker
            key={mark.id}
            center={[mark.lat, mark.lng]}
            radius={7}
            pathOptions={{
              color: "#fff",
              weight: 2,
              fillColor: mark.severity === "CRITICAL" ? "#dc2626" : "#f59e0b",
              fillOpacity: 1,
            }}
            eventHandlers={{ click: () => onSelectMark(mark.id) }}
          >
            <Tooltip direction="top">
              {severityLabel(mark.severity)} · {mark.label}
            </Tooltip>
          </CircleMarker>
        ))}
        <Marker position={[current.lat, current.lng]} icon={icon} zIndexOffset={1000} />
      </MapContainer>
    </div>
  );
}

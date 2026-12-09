import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker } from "react-leaflet";
import { BaseTileLayer } from "./BaseTileLayer";
import { droneIconSvg } from "./droneIconSvg";
import { geocodeAddress } from "./geocode";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "~/components/ui/dialog";

const pinIcon = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;background:#dc2626;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 22],
});

/** F1-G22 — điểm là vị trí drone: icon drone thay cho ghim đỏ (mọi bản đồ có drone đều dùng icon drone). */
const droneIcon = L.divIcon({
  className: "",
  html: `<div style="width:34px;height:34px;border-radius:9999px;background:#0a2342;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">${droneIconSvg(18, "#fff")}</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

/** Ghim đỏ cho một địa điểm, hoặc icon drone khi điểm là vị trí drone. */
export type MapPointMarker = "pin" | "drone";

/** Bản đồ nhỏ ghim một điểm — cùng nền bản đồ với mọi bản đồ khác của web và app (F3-G16). */
export function MapPointView({
  lat,
  lng,
  zoom = 16,
  className = "h-48 w-full",
  marker = "pin",
}: {
  lat: number;
  lng: number;
  zoom?: number;
  className?: string;
  marker?: MapPointMarker;
}) {
  return (
    <div className={`overflow-hidden rounded-md border ${className}`}>
      <MapContainer
        key={`${lat},${lng}`}
        center={[lat, lng]}
        zoom={zoom}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <BaseTileLayer />
        <Marker position={[lat, lng]} icon={marker === "drone" ? droneIcon : pinIcon} />
      </MapContainer>
    </div>
  );
}

/** Điểm cần xem: có toạ độ thì ghim đúng chỗ, chỉ có địa chỉ thì tự tra vị trí gần đúng. */
export type MapPoint = { title?: string } & (
  | { lat: number; lng: number; address?: undefined }
  | { address: string; lat?: undefined; lng?: undefined }
);

/** Tra toạ độ theo địa chỉ khi điểm không có sẵn toạ độ. `null` = đang tra, `false` = không tìm thấy. */
function useResolvedPoint(point: MapPoint, enabled: boolean) {
  const { lat, lng, address } = point;
  const [found, setFound] = useState<{ lat: number; lng: number } | null | false>(null);
  useEffect(() => {
    if (!enabled || address == null) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let active = true;
    setFound(null);
    void geocodeAddress(address, controller.signal).then((p) => {
      if (active) setFound(p ?? false);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [address, enabled]);
  return lat != null && lng != null ? { lat, lng } : found;
}

/** Hộp bản đồ xem một điểm NGAY TRONG WEB — không có lối nào nhảy sang Google Maps (F3-G16). */
export function MapPointDialog({
  open,
  onOpenChange,
  marker = "pin",
  ...point
}: MapPoint & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  marker?: MapPointMarker;
}) {
  const { t } = useTranslation();
  const resolved = useResolvedPoint(point, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{point.title ?? t("common.coordinates.mapTitle")}</DialogTitle>
        </DialogHeader>
        {open && resolved ? (
          <MapPointView lat={resolved.lat} lng={resolved.lng} className="h-[420px] w-full" marker={marker} />
        ) : (
          <div className="flex h-[420px] w-full items-center justify-center rounded-md border p-4 text-center text-sm text-muted-foreground">
            {resolved === false
              ? t("common.coordinates.addressNotFound")
              : t("common.coordinates.findingAddress")}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          {point.address != null && <span>{point.address}</span>}
          {resolved && (
            <span className="font-mono">
              {resolved.lat.toFixed(6)}, {resolved.lng.toFixed(6)}
            </span>
          )}
          {point.address != null && resolved && (
            <span className="w-full text-amber-600">{t("common.coordinates.approximate")}</span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Nút / chữ mở {@link MapPointDialog}. */
export function useMapPointDialog() {
  const [point, setPoint] = useState<MapPoint | null>(null);
  const dialog = point ? (
    <MapPointDialog {...point} open onOpenChange={(open) => !open && setPoint(null)} />
  ) : null;
  return { openMap: setPoint, dialog };
}

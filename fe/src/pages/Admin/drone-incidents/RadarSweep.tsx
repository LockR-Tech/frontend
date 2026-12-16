import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { Marker, useMap } from "react-leaflet";

/**
 * Vòng quét radar đúng bán kính (m) quanh điểm sự cố drone (F1-G30). Vẽ bằng marker HTML (CSS `.lockr-radar`
 * trong index.css) nên phải tính lại kích thước điểm ảnh mỗi lần đổi mức zoom.
 */
export function RadarSweep({ lat, lng, radiusM }: { lat: number; lng: number; radiusM: number }) {
  const map = useMap();
  const [px, setPx] = useState(0);

  useEffect(() => {
    const update = () => {
      const center = L.latLng(lat, lng);
      const east = center.toBounds(radiusM * 2).getNorthEast();
      const a = map.latLngToLayerPoint(center);
      const b = map.latLngToLayerPoint(L.latLng(lat, east.lng));
      setPx(Math.round(Math.abs(b.x - a.x)));
    };
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map, lat, lng, radiusM]);

  const icon = useMemo(
    () =>
      L.divIcon({
        className: "",
        iconSize: [px * 2, px * 2],
        iconAnchor: [px, px],
        html: `<div class="lockr-radar" style="width:${px * 2}px;height:${px * 2}px;"></div>`,
      }),
    [px],
  );

  // Vòng quá nhỏ thì không thấy; quá lớn (zoom sát) thì vẽ nặng mà không thấy được cả vòng — bỏ hiệu ứng quét.
  if (px < 8 || px > 4000) return null;
  return (
    <Marker
      position={[lat, lng]}
      icon={icon}
      interactive={false}
      keyboard={false}
      zIndexOffset={-1000}
    />
  );
}

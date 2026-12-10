import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { useTranslation } from "react-i18next";
import { Maximize2, Minimize2 } from "lucide-react";

/**
 * NÃºt xem báº£n Ä‘á»“ toÃ n mÃ n hÃ¬nh (giá»‘ng nÃºt â¤¢ trÃªn app). Äáº·t TRONG <MapContainer>: khung báº£n Ä‘á»“ Ä‘á»•i cá»¡ thÃ¬
 * Leaflet pháº£i tÃ­nh láº¡i kÃ­ch thÆ°á»›c, khÃ´ng thÃ¬ ná»n báº£n Ä‘á»“ bá»‹ há»Ÿ xÃ¡m. Esc Ä‘á»ƒ thu nhá».
 */
export function MapExpandButton({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const map = useMap();

  useEffect(() => {
    const id = window.setTimeout(() => map.invalidateSize(), 50);
    if (expanded) map.scrollWheelZoom.enable();
    else map.scrollWheelZoom.disable();
    return () => window.clearTimeout(id);
  }, [expanded, map]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onToggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, onToggle]);

  const label = expanded ? t("common.coordinates.exitFullscreen") : t("common.coordinates.fullscreen");
  return (
    <div className="leaflet-top leaflet-right">
      <div className="leaflet-control leaflet-bar">
        <a
          href="#"
          role="button"
          title={label}
          aria-label={label}
          className="!flex items-center justify-center"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggle();
          }}
        >
          {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </a>
      </div>
    </div>
  );
}

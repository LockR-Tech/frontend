import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ExternalLink,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
import type { TechnicianPresenceResponse } from "~/stores/apis/admin/lockerOps";

export interface TechnicianCandidateUser {
  id: number;
  fullName?: string | null;
  name?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
}

interface TechnicianCandidatePickerProps {
  technicians: TechnicianCandidateUser[];
  presences: TechnicianPresenceResponse[];
  isLoadingPresences?: boolean;
  deviceCoords?: { lat: number; lng: number } | null;
  selectedId: number | "";
  onSelect: (id: number | "") => void;
  /** Cho phép chọn option "Giữ KTV hiện tại" (dùng trong modal nghiệm thu khi chấm Không đạt). */
  allowKeepDefault?: boolean;
  defaultTechnicianLabel?: string | null;
  /** ID KTV phụ trách thiết bị gốc (để gắn nhãn "trả lại KTV thiết bị" khi đổi KTV kỳ quá hạn). */
  primaryTechnicianId?: number | null;
  accent?: "rose" | "blue";
}

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistanceVn(km: number): string {
  if (km < 1) {
    return `${Math.max(10, Math.round(km * 1000))} m`;
  }
  if (km < 10) {
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(km)} km`;
}

export function TechnicianCandidatePicker({
  technicians,
  presences,
  isLoadingPresences = false,
  deviceCoords,
  selectedId,
  onSelect,
  allowKeepDefault = false,
  defaultTechnicianLabel,
  primaryTechnicianId,
  accent = "rose",
}: TechnicianCandidatePickerProps) {
  const [search, setSearch] = useState("");

  const presenceMap = useMemo(() => {
    const map = new Map<number, TechnicianPresenceResponse>();
    for (const p of presences) {
      map.set(p.userId, p);
    }
    return map;
  }, [presences]);

  const enriched = useMemo(() => {
    const items = technicians.map((tech) => {
      const presence = presenceMap.get(tech.id);
      const onDuty = Boolean(presence?.onDuty);
      const hasTechGps =
        typeof presence?.latitude === "number" &&
        typeof presence?.longitude === "number";
      const distanceKm =
        deviceCoords && hasTechGps
          ? haversineKm(
              deviceCoords.lat,
              deviceCoords.lng,
              presence!.latitude!,
              presence!.longitude!,
            )
          : null;
      const displayName = tech.fullName || tech.name || `KTV #${tech.id}`;
      return {
        tech,
        displayName,
        onDuty,
        distanceKm,
        hasTechGps,
        isPrimary: primaryTechnicianId != null && tech.id === primaryTechnicianId,
      };
    });

    // Ưu tiên: Đang trong ca + có GPS (gần nhất) → Đang trong ca (chưa có GPS) → Ngoài ca + có GPS (gần nhất) → Ngoài ca
    items.sort((a, b) => {
      if (a.onDuty !== b.onDuty) return a.onDuty ? -1 : 1;
      if (a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm != null) return -1;
      if (b.distanceKm != null) return 1;
      return a.displayName.localeCompare(b.displayName, "vi");
    });

    return items;
  }, [technicians, presenceMap, deviceCoords, primaryTechnicianId]);

  const onDutyCount = useMemo(
    () => enriched.filter((e) => e.onDuty).length,
    [enriched],
  );
  const offDutyCount = enriched.length - onDutyCount;

  // KTV gần thiết bị nhất (ưu tiên người đang trong ca; nếu không có ai trong ca có GPS thì lấy gần nhất chung)
  const nearestCandidate = useMemo(() => {
    const onDutyWithDist = enriched.find(
      (e) => e.onDuty && e.distanceKm != null,
    );
    if (onDutyWithDist) return onDutyWithDist;
    return enriched.find((e) => e.distanceKm != null) ?? null;
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enriched;
    return enriched.filter(
      (e) =>
        e.displayName.toLowerCase().includes(q) ||
        (e.tech.phoneNumber ?? "").toLowerCase().includes(q),
    );
  }, [enriched, search]);

  const activeBorder =
    accent === "blue"
      ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-300"
      : "border-rose-500 bg-rose-50/70 ring-1 ring-rose-300";
  const activeCheckBg = accent === "blue" ? "bg-blue-600" : "bg-rose-600";

  return (
    <div className="space-y-2">
      {/* Thanh tóm tắt ca trực & gợi ý KTV gần thiết bị nhất */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Đang trong ca: {onDutyCount}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Ngoài ca: {offDutyCount}
          </span>
          {isLoadingPresences && (
            <span className="text-[10px] text-muted-foreground">
              Đang cập nhật ca trực & vị trí...
            </span>
          )}
        </div>
        {!deviceCoords && (
          <span className="text-[10px] text-muted-foreground italic">
            Thiết bị chưa có toạ độ GPS
          </span>
        )}
      </div>

      {/* Gợi ý KTV gần thiết bị nhất */}
      {nearestCandidate && nearestCandidate.distanceKm != null && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-indigo-50/80 border border-indigo-200/90 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="text-indigo-950 truncate">
              <strong>Gần thiết bị nhất:</strong>{" "}
              <span className="font-semibold">
                {nearestCandidate.displayName}
              </span>{" "}
              <span className="font-mono font-semibold text-indigo-700">
                (~{formatDistanceVn(nearestCandidate.distanceKm)})
              </span>
              {nearestCandidate.onDuty ? (
                <span className="text-emerald-700 font-semibold">
                  {" "}
                  · Đang trong ca
                </span>
              ) : (
                <span className="text-slate-600"> · Ngoài ca</span>
              )}
            </span>
          </div>
          {selectedId !== nearestCandidate.tech.id && (
            <button
              type="button"
              onClick={() => onSelect(nearestCandidate.tech.id)}
              className="shrink-0 px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[10px] cursor-pointer transition-colors"
            >
              Chọn nhanh
            </button>
          )}
        </div>
      )}

      {/* Ô tìm nhanh nếu danh sách dài */}
      {enriched.length > 5 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm KTV theo tên hoặc SĐT..."
            className="h-8 pl-8 text-xs bg-background"
          />
        </div>
      )}

      {/* Danh sách KTV có trạng thái ca trực & khoảng cách tới thiết bị */}
      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
        {allowKeepDefault && (
          <button
            type="button"
            onClick={() => onSelect("")}
            className={`w-full text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
              selectedId === ""
                ? activeBorder
                : "border-border/80 bg-background hover:bg-muted/30"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  selectedId === ""
                    ? `${activeCheckBg} border-transparent text-white`
                    : "border-muted-foreground/40 bg-background"
                }`}
              >
                {selectedId === "" && <Check className="w-2.5 h-2.5" />}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">
                  Giữ nguyên KTV hiện tại
                  {defaultTechnicianLabel ? ` (${defaultTechnicianLabel})` : ""}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Giao phiếu khắc phục cho đúng KTV vừa phụ trách
                </p>
              </div>
            </div>
          </button>
        )}

        {filtered.length === 0 ? (
          <div className="p-3 rounded-lg border border-dashed border-border text-center text-[11px] text-muted-foreground">
            Không tìm thấy KTV phù hợp.
          </div>
        ) : (
          filtered.map((item) => {
            const isSelected = selectedId === item.tech.id;
            const isNearest = nearestCandidate?.tech.id === item.tech.id;
            return (
              <button
                key={item.tech.id}
                type="button"
                onClick={() => onSelect(item.tech.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? activeBorder
                    : "border-border/80 bg-background hover:bg-muted/30"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      isSelected
                        ? `${activeCheckBg} border-transparent text-white`
                        : "border-muted-foreground/40 bg-background"
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {item.displayName}
                      </span>
                      {item.isPrimary && (
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1.5 py-0 h-4 bg-blue-50 text-blue-700 border-blue-200 font-semibold"
                        >
                          Trả lại KTV thiết bị
                        </Badge>
                      )}
                    </div>
                    {item.tech.phoneNumber && (
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {item.tech.phoneNumber}
                      </p>
                    )}
                  </div>
                </div>

                {/* Cột phải: Badge trạng thái ca trực + khoảng cách tới thiết bị */}
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  {item.distanceKm != null ? (
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-mono font-semibold px-1.5 py-0 h-5 gap-1 ${
                        isNearest
                          ? "bg-indigo-50 text-indigo-700 border-indigo-300"
                          : "bg-muted/50 text-foreground border-border/70"
                      }`}
                    >
                      {isNearest ? (
                        <Navigation className="w-2.5 h-2.5 shrink-0" />
                      ) : (
                        <MapPin className="w-2.5 h-2.5 shrink-0 text-muted-foreground" />
                      )}
                      {isNearest
                        ? `Gần nhất · ${formatDistanceVn(item.distanceKm)}`
                        : formatDistanceVn(item.distanceKm)}
                    </Badge>
                  ) : (
                    <span className="text-[10px] text-muted-foreground/80 italic">
                      Chưa có GPS
                    </span>
                  )}

                  {item.onDuty ? (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold px-1.5 py-0 h-5 bg-emerald-50 text-emerald-700 border-emerald-200 gap-1"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Đang trong ca
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-medium px-1.5 py-0 h-5 bg-slate-100 text-slate-600 border-slate-200 gap-1"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                      Ngoài ca
                    </Badge>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Link xem hồ sơ KTV đang chọn (mở tab mới để không mất nội dung modal) */}
      {selectedId !== "" && (
        <div className="flex items-center justify-end pt-0.5">
          <Link
            to={`/admin/technicians/${selectedId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline font-medium"
          >
            <UserCheck className="w-3 h-3" />
            Xem hồ sơ KTV đã chọn
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      )}
    </div>
  );
}

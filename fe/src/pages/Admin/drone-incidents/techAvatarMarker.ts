import L from "leaflet";
import { droneIconSvg } from "~/components/shared/map/droneIconSvg";
import { kmLabel } from "../drone-orders/journey";

/**
 * Marker KTV trên bản đồ điều phối sự cố drone (F1-G30): ảnh đại diện tròn, tên ngay dưới ảnh.
 * Không có ảnh (hoặc ảnh lỗi) thì hiện chữ cái đầu của tên trên nền màu chuyên môn.
 */
export type TechRole = "LOCKER_TECHNICIAN" | "DRONE_TECHNICIAN";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** URL ảnh đặt trong `url('…')` của thuộc tính style — chỉ nhận http(s), bỏ ký tự phá chuỗi. */
function cssImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return escapeHtml(trimmed.replace(/['"\\()\s]/g, (ch) => encodeURIComponent(ch)));
}

export function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const picked = parts.length === 1 ? [parts[0]] : [parts[parts.length - 2], parts[parts.length - 1]];
  return picked.map((p) => p.charAt(0).toUpperCase()).join("");
}

export function shortTechName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 2) return fullName;
  return `${parts[parts.length - 2]} ${parts[parts.length - 1]}`;
}

export interface TechAvatarOptions {
  role: TechRole;
  fullName: string;
  imageUrl?: string | null;
  distanceKm: number | null;
  selected: boolean;
  onDuty: boolean;
  /** Trạng thái lời báo việc của hệ thống cho KTV này (OFFERED/CLAIMED/WITHDRAWN), nếu có. */
  offerStatus?: string | null;
  /** Nhãn đã dịch cho huy hiệu báo việc, ví dụ "Đã báo" / "Đã nhận". */
  offerLabel?: string | null;
}

const ROLE_COLORS: Record<TechRole, { ring: string; fill: string }> = {
  LOCKER_TECHNICIAN: { ring: "#0284c7", fill: "linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%)" },
  DRONE_TECHNICIAN: { ring: "#ea580c", fill: "linear-gradient(135deg,#fb923c 0%,#c2410c 100%)" },
};

const AVATAR = 42;
const ICON_WIDTH = 132;

export function createTechAvatarIcon(opts: TechAvatarOptions) {
  const colors = ROLE_COLORS[opts.role];
  const name = escapeHtml(shortTechName(opts.fullName));
  const initials = escapeHtml(initialsOf(opts.fullName));
  const distance = opts.distanceKm != null ? ` · ${escapeHtml(kmLabel(opts.distanceKm))}` : "";
  const image = cssImageUrl(opts.imageUrl);
  const claimed = opts.offerStatus === "CLAIMED";
  const offered = opts.offerStatus === "OFFERED";

  const borderColor = opts.selected || claimed ? "#10b981" : offered ? "#f59e0b" : "#ffffff";
  const ring = opts.selected
    ? "box-shadow:0 0 0 4px rgba(16,185,129,0.45),0 6px 14px rgba(0,0,0,0.35);transform:scale(1.08);"
    : offered
      ? "box-shadow:0 0 0 4px rgba(245,158,11,0.4),0 4px 10px rgba(0,0,0,0.3);"
      : "box-shadow:0 3px 8px rgba(0,0,0,0.3);";

  const photo = image
    ? `<div style="position:absolute;inset:0;border-radius:9999px;background-image:url('${image}');background-size:cover;background-position:center;"></div>`
    : "";

  const roleBadge = `<div style="position:absolute;bottom:-3px;right:-4px;width:17px;height:17px;border-radius:9999px;background:#ffffff;border:1.5px solid ${colors.ring};box-shadow:0 1px 3px rgba(0,0,0,0.25);display:flex;align-items:center;justify-content:center;font-size:9px;line-height:1;">${
    opts.role === "DRONE_TECHNICIAN" ? droneIconSvg(10, colors.ring) : "🏢"
  }</div>`;

  const dutyDot = `<span style="position:absolute;top:-1px;right:-1px;width:10px;height:10px;border-radius:9999px;background:${
    opts.onDuty ? "#10b981" : "#94a3b8"
  };border:1.5px solid #ffffff;"></span>`;

  const offerBadge =
    opts.offerLabel && (offered || claimed)
      ? `<div style="position:absolute;top:-9px;left:50%;transform:translateX(-50%);padding:0 5px;border-radius:9999px;font-size:9px;line-height:13px;font-weight:700;white-space:nowrap;color:#ffffff;background:${
          claimed ? "#059669" : "#d97706"
        };box-shadow:0 1px 3px rgba(0,0,0,0.3);">${escapeHtml(opts.offerLabel)}</div>`
      : "";

  const pill = opts.selected || claimed
    ? "background:#065f46;color:#d1fae5;border:1px solid #10b981;font-weight:700;"
    : "background:rgba(15,23,42,0.88);color:#ffffff;border:1px solid rgba(255,255,255,0.25);font-weight:600;";

  return L.divIcon({
    className: "",
    iconSize: [ICON_WIDTH, AVATAR + 22],
    iconAnchor: [ICON_WIDTH / 2, AVATAR / 2],
    popupAnchor: [0, -AVATAR / 2 - 4],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;width:${ICON_WIDTH}px;cursor:pointer;user-select:none;">
        <div style="position:relative;width:${AVATAR}px;height:${AVATAR}px;border-radius:9999px;background:${colors.fill};border:2.5px solid ${borderColor};${ring}display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:14px;letter-spacing:0.5px;transition:all 0.15s ease-in-out;">
          <span>${initials}</span>
          ${photo}
          ${offerBadge}
          ${roleBadge}
          ${dutyDot}
        </div>
        <div style="margin-top:3px;padding:1px 7px;border-radius:9999px;${pill}box-shadow:0 1.5px 4px rgba(0,0,0,0.25);font-size:10.5px;line-height:14px;white-space:nowrap;max-width:${ICON_WIDTH - 4}px;overflow:hidden;text-overflow:ellipsis;">
          ${name}${distance}
        </div>
      </div>
    `,
  });
}

/** Bán kính mặc định của bản đồ: bán kính hệ thống đã báo việc (km), không có thì 5 km. */
export function defaultRadiusKm(recoveryOfferRadiusM: number | null | undefined): number {
  if (recoveryOfferRadiusM && recoveryOfferRadiusM > 0) {
    return Math.round((recoveryOfferRadiusM / 1000) * 10) / 10;
  }
  return 5;
}

/** Nút chọn bán kính: các mức cố định + bán kính hệ thống đã dùng (nếu khác), 0 = tất cả. */
export function radiusOptions(base: readonly number[], incidentRadiusKm: number): number[] {
  const values = new Set(base.filter((r) => r > 0));
  values.add(incidentRadiusKm);
  return [...[...values].sort((a, b) => a - b), 0];
}

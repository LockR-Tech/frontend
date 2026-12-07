// Tìm trạm Kiosk trong ô chọn của biểu mẫu kế hoạch kiểm tra: gõ không dấu, nhiều từ, theo tên / mã / địa chỉ.

export interface StationLike {
  name?: string | null;
  code?: string | null;
  address?: string | null;
}

/** Bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng: "Tủ ĐH  Hutech" ⇒ "tu dh hutech". */
export const foldVi = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Nhãn một dòng như danh sách cũ: "Tên (MÃ) — địa chỉ". */
export const stationLabel = (station: StationLike): string =>
  `${station.name ?? ""} (${station.code ?? ""})${station.address ? ` — ${station.address}` : ""}`;

/** Các chuỗi đem so khớp: tên, mã, địa chỉ. */
export const stationKeywords = (station: StationLike): string[] =>
  [station.name, station.code, station.address].filter((v): v is string => !!v);

/**
 * Bộ lọc cho cmdk: mọi từ người dùng gõ đều phải có trong tên / mã / địa chỉ (không phân biệt dấu).
 * "hutech binh thanh" ⇒ ra "Tủ ĐH Hutech … Bình Thạnh". Ô trống ⇒ hiện tất cả.
 */
export const matchStation = (_value: string, search: string, keywords?: string[]): number => {
  const words = foldVi(search).split(" ").filter(Boolean);
  if (words.length === 0) return 1;
  const haystack = foldVi((keywords ?? []).join(" "));
  return words.every((w) => haystack.includes(w)) ? 1 : 0;
};

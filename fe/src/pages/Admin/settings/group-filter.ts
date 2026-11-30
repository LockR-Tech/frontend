// Lọc nhanh theo mục ("Giá & phí", "Thời hạn & tự động hoá"…) trên trang Cấu hình nghiệp vụ.
// Chỉ chứa logic thuần để kiểm bằng node --test — không import component / alias.

interface GroupItem {
  key: string;
}

interface GroupLike<T extends GroupItem> {
  name: string;
  items: T[];
}

export interface GroupFilterOption {
  id: string;
  name: string;
  /** Số quy tắc của mục (đang tìm kiếm ⇒ số quy tắc khớp từ khoá). */
  count: number;
  /** Số thay đổi chưa lưu trong mục. */
  changed: number;
}

/**
 * Mã mục dùng cho URL và trạng thái lọc = khoá của quy tắc đầu tiên. Không dùng tên mục vì server trả tên theo
 * ngôn ngữ đang chọn — đổi VI/EN sẽ mất lựa chọn.
 */
export function groupId<T extends GroupItem>(group: GroupLike<T>): string {
  return group.items[0]?.key ?? group.name;
}

/** Mục đang chọn; mã lạ (link cũ, quy tắc đã bỏ) ⇒ `null` = xem tất cả. */
export function findGroup<T extends GroupItem>(
  groups: GroupLike<T>[],
  id: string | null | undefined,
): GroupLike<T> | null {
  if (!id) return null;
  return groups.find((group) => groupId(group) === id) ?? null;
}

export function groupOptions<T extends GroupItem>(
  groups: GroupLike<T>[],
  matches: (item: T) => boolean,
  changedKeys: ReadonlySet<string>,
): GroupFilterOption[] {
  return groups.map((group) => ({
    id: groupId(group),
    name: group.name,
    count: group.items.filter(matches).length,
    changed: group.items.filter((item) => changedKeys.has(item.key)).length,
  }));
}

/** Các mục cần hiện: theo mục đang chọn và từ khoá; mục không còn quy tắc nào thì ẩn. */
export function visibleGroups<T extends GroupItem>(
  groups: GroupLike<T>[],
  activeId: string | null | undefined,
  matches: (item: T) => boolean,
): (GroupLike<T> & { id: string })[] {
  const active = findGroup(groups, activeId);
  return (active ? [active] : groups)
    .map((group) => ({ id: groupId(group), name: group.name, items: group.items.filter(matches) }))
    .filter((group) => group.items.length > 0);
}

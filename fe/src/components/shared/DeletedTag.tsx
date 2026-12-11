import { useTranslation } from "react-i18next";

/** Nhãn nhỏ cạnh tên người dùng đã bị xoá: tên vẫn giữ để đọc lịch sử, hồ sơ mở ở chế độ chỉ xem. */
export function DeletedTag() {
  const { t } = useTranslation();
  return (
    <span className="shrink-0 rounded border border-rose-500/30 bg-rose-500/10 px-1 py-px text-[10px] font-medium leading-none text-rose-700 dark:text-rose-300">
      {t("admin.users.detail.deletedBadge")}
    </span>
  );
}

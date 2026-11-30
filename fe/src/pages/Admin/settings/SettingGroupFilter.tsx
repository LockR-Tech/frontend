import { forwardRef, useEffect, useRef } from "react";
import { LayoutGrid, ListFilter, X, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";
import type { GroupFilterOption } from "./group-filter";
import { groupIcon } from "./group-icons";

interface SettingGroupFilterProps {
  options: GroupFilterOption[];
  activeId: string | null;
  /** Số quy tắc đang hiện / tổng số quy tắc của tab. */
  shown: number;
  total: number;
  onChange: (id: string | null) => void;
}

/**
 * Thanh "Lọc nhanh" theo mục quy tắc: dính dưới header khi cuộn để đổi mục mà không phải kéo lại đầu trang.
 * Điện thoại: một hàng cuộn ngang; màn rộng: xuống dòng.
 */
export const SettingGroupFilter = forwardRef<HTMLDivElement, SettingGroupFilterProps>(
  function SettingGroupFilter({ options, activeId, shown, total, onChange }, ref) {
    const { t } = useTranslation();
    const allCount = options.reduce((sum, option) => sum + option.count, 0);
    const filtering = activeId !== null;

    return (
      // Nền trùng nền trang để nội dung cuộn phía sau không lộ ở góc bo; màn hình thấp (điện thoại xoay ngang) thì không dính.
      <div
        ref={ref}
        className="z-20 -mx-1 !mb-2 bg-background px-1 py-2 [@media(min-height:640px)]:sticky [@media(min-height:640px)]:top-16"
      >
        <div
          data-tour="settings-group-filter"
          className="rounded-2xl border border-border/60 bg-card shadow-sm"
        >
          <div className="flex items-center justify-between gap-3 px-4 pt-3">
            <div className="flex min-w-0 items-center gap-2">
              <ListFilter className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="shrink-0 text-xs font-semibold text-foreground">
                {t("admin.settings.groupFilter.label")}
              </span>
              <span className="truncate text-xs text-muted-foreground" aria-live="polite">
                {shown === total
                  ? t("admin.settings.groupFilter.hint")
                  : t("admin.settings.groupFilter.showing", { shown, total })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onChange(null)}
              // Giữ chỗ khi chưa lọc để thanh không giật chiều cao.
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !filtering && "invisible",
              )}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              {t("admin.settings.groupFilter.clear")}
            </button>
          </div>

          <div
            role="group"
            aria-label={t("admin.settings.groupFilter.aria")}
            className="relative flex gap-2 overflow-x-auto px-4 pb-3 pt-2 [scrollbar-width:none] [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-28px),transparent)] lg:flex-wrap lg:overflow-visible lg:[mask-image:none] [&::-webkit-scrollbar]:hidden"
          >
            <FilterChip
              icon={LayoutGrid}
              label={t("admin.settings.groupFilter.all")}
              count={allCount}
              active={!filtering}
              onClick={() => onChange(null)}
            />
            {options.map((option) => (
              <FilterChip
                key={option.id}
                icon={groupIcon(option.id)}
                label={option.name}
                count={option.count}
                changed={option.changed}
                active={option.id === activeId}
                onClick={() => onChange(option.id === activeId ? null : option.id)}
              />
            ))}
          </div>
        </div>
      </div>
    );
  },
);

interface FilterChipProps {
  icon: LucideIcon;
  label: string;
  count: number;
  changed?: number;
  active: boolean;
  onClick: () => void;
}

function FilterChip({ icon: Icon, label, count, changed = 0, active, onClick }: FilterChipProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);

  // Điện thoại cuộn ngang: mục đang chọn (kể cả mở từ link) luôn nằm trong tầm nhìn. Chỉ cuộn hàng nút, không cuộn trang.
  useEffect(() => {
    const chip = ref.current;
    const row = chip?.parentElement;
    if (!active || !chip || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      disabled={count === 0 && !active}
      onClick={onClick}
      className={cn(
        "group inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border pl-2.5 pr-1.5 text-xs font-medium transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
        "disabled:cursor-not-allowed disabled:opacity-45",
        active
          ? "border-primary bg-primary text-primary-foreground shadow-sm"
          : "border-border bg-background text-foreground/80 enabled:hover:-translate-y-px enabled:hover:border-primary/40 enabled:hover:text-foreground enabled:hover:shadow-sm",
      )}
    >
      <Icon
        className={cn(
          "h-3.5 w-3.5 shrink-0 transition-colors",
          active ? "text-primary-foreground" : "text-muted-foreground group-enabled:group-hover:text-foreground",
        )}
        aria-hidden
      />
      <span>{label}</span>
      <span
        className={cn(
          "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
          active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        {count}
      </span>
      {changed > 0 && (
        <span
          className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white"
          title={t("admin.settings.panel.unsavedCount", { count: changed })}
          aria-label={t("admin.settings.panel.unsavedCount", { count: changed })}
        >
          {changed}
        </span>
      )}
    </button>
  );
}

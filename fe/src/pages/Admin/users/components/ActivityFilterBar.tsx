import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

export interface ActivitySelectFilter {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  widthClass?: string;
  options: Array<{ value: string; label: string }>;
}

interface ActivityFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  selects?: ActivitySelectFilter[];
  hasActiveFilters?: boolean;
  onClear?: () => void;
  extra?: ReactNode;
}

/** Thanh tìm kiếm tức thì (gõ từ 1 ký tự, không cần Enter) + bộ lọc dùng chung cho các tab con chi tiết người dùng. */
export function ActivityFilterBar({
  search,
  onSearchChange,
  searchPlaceholder,
  selects = [],
  hasActiveFilters = false,
  onClear,
  extra,
}: ActivityFilterBarProps) {
  const { t } = useTranslation();

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-8 pl-8 pr-7 text-xs"
          />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t("admin.users.activity.filters.clearInput")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
        </div>

        {selects.map((sel, index) => (
          <Select key={`${sel.placeholder}-${index}`} value={sel.value} onValueChange={sel.onChange}>
            <SelectTrigger className={`h-8 text-xs ${sel.widthClass ?? "w-36"}`}>
              <SelectValue placeholder={sel.placeholder} />
            </SelectTrigger>
            <SelectContent>
              {sel.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}

        {hasActiveFilters && onClear && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="mr-1 h-3.5 w-3.5" />
            {t("table.clearFilters")}
          </Button>
        )}
      </div>

      {extra}
    </div>
  );
}

import { useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { matchStation, stationKeywords, stationLabel, type StationLike } from "./stationSearch";

export interface KioskStationOption extends StationLike {
  id: number;
}

interface KioskStationPickerProps {
  /** "" = chưa chọn. */
  value: number | "";
  onChange: (lockerId: number) => void;
  stations: KioskStationOption[];
  placeholder: string;
  invalid?: boolean;
}

/**
 * Ô chọn "Trạm Kiosk" có ô tìm kiếm (biểu mẫu kế hoạch kiểm tra). Giữ nguyên nhãn và
 * giao diện của ô chọn cũ, thêm ô gõ để lọc theo tên / mã tủ / địa chỉ, không dấu vẫn ra.
 */
export function KioskStationPicker({
  value,
  onChange,
  stations,
  placeholder,
  invalid,
}: KioskStationPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const selected = value === "" ? undefined : stations.find((s) => s.id === value);
  const selectedLabel = selected ? stationLabel(selected) : undefined;

  return (
    // `modal`: Popover nằm trong Dialog — không có thì Dialog chặn cuộn và gõ vào ô tìm.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          title={selectedLabel}
          className={cn(
            "flex h-9 w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-md border bg-background px-2.5 py-2 text-xs font-medium ring-offset-background transition-all focus:outline-none focus:ring-1 focus:ring-ring focus:border-ring",
            invalid ? "border-rose-500 ring-1 ring-rose-500/40" : "border-border/80",
          )}
        >
          <span className={cn("min-w-0 truncate text-left", !selectedLabel && "text-muted-foreground")}>
            {selectedLabel ?? placeholder}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="z-[60] w-[var(--radix-popover-trigger-width)] min-w-72 p-0"
      >
        <Command filter={matchStation}>
          <CommandInput
            placeholder={t("admin.maintenance.schedules.form.stationSearch")}
            className="h-9 text-xs"
          />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-5 text-center text-xs text-muted-foreground">
              {t("admin.maintenance.schedules.form.stationSearchEmpty")}
            </CommandEmpty>
            <CommandGroup>
              {stations.map((s) => {
                const label = stationLabel(s);
                return (
                  <CommandItem
                    key={s.id}
                    value={`station-${s.id}`}
                    keywords={stationKeywords(s)}
                    title={label}
                    onSelect={() => {
                      onChange(s.id);
                      setOpen(false);
                    }}
                    className="gap-2 text-xs"
                  >
                    <MapPin size={13} className="shrink-0 text-orange-500" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <Check
                      size={13}
                      className={cn("shrink-0", s.id === value ? "opacity-100" : "opacity-0")}
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

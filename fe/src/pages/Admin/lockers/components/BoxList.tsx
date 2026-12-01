import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { getCellStatusLabel, getCellTypeLabel, isDoorOpen } from "~/lib/lockerLayoutHelper";
import type { CellResponse } from "~/stores/apis/admin/lockerOps";

/** Danh sách ô: số ô, loại, cỡ, trạng thái; `extra` là phần riêng của từng trang (đơn, phiếu sự cố…). */
export function BoxRows({ cells, extra }: { cells: CellResponse[]; extra?: (cell: CellResponse) => ReactNode }) {
  const { t } = useTranslation();
  if (cells.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{t("admin.lockers.boxList.empty")}</p>;
  }
  return (
    <ul className="space-y-2">
      {[...cells]
        .sort((a, b) => a.boxNumber - b.boxNumber)
        .map((cell) => (
          <li key={cell.id} className="space-y-1.5 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{t("admin.lockers.boxLabel", { number: cell.boxNumber })}</p>
                <p className="text-xs text-muted-foreground">
                  {[getCellTypeLabel(cell), cell.size].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isDoorOpen(cell) && (
                  <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[11px] text-amber-800">
                    {t("admin.lockers.cell.doorOpen")}
                  </Badge>
                )}
                <Badge variant="outline" className="text-[11px]">
                  {getCellStatusLabel(cell)}
                </Badge>
              </div>
            </div>
            {cell.faultReason && <p className="text-xs text-rose-700 dark:text-rose-300">{cell.faultReason}</p>}
            {extra?.(cell)}
          </li>
        ))}
    </ul>
  );
}

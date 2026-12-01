import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Skeleton } from "~/components/ui/skeleton";
import { useGetLockerLayoutQuery } from "~/stores/apis/admin/lockerOps";
import type { AdminLockerResponse } from "~/types/admin/locker";
import { BoxRows } from "~/pages/Admin/lockers/components/BoxList";
import { BOX_FILTERS } from "~/pages/Admin/lockers/components/box-filters";

export type StoreBoxFilter = "ALL" | "AVAILABLE" | "USED";

function LockerBoxes({ locker, filter }: { locker: AdminLockerResponse; filter: StoreBoxFilter }) {
  const { t } = useTranslation();
  const { data, isLoading } = useGetLockerLayoutQuery(locker.id);
  const cells = data?.data?.cells ?? [];
  // Kiosk không nhận đơn mới thì server tính 0 ô trống (cùng cách với con số trên thẻ).
  const accepting = (locker.availableBoxes ?? 0) > 0;
  const isFree = (cell: (typeof cells)[number]) => accepting && BOX_FILTERS.AVAILABLE(cell);
  const shown = filter === "ALL" ? cells : cells.filter((cell) => isFree(cell) === (filter === "AVAILABLE"));

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">
          {locker.name}
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            {t("admin.lockers.table.boxCount", { count: shown.length })}
          </span>
        </h4>
        <Link
          to={`/admin/lockers/${locker.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          {locker.code} <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
      {isLoading ? <Skeleton className="h-16 w-full" /> : <BoxRows cells={shown} />}
      {filter === "AVAILABLE" && !isLoading && !accepting && cells.some(BOX_FILTERS.AVAILABLE) && (
        <p className="text-xs text-amber-700 dark:text-amber-300">{t("admin.stores.boxList.notAccepting")}</p>
      )}
    </section>
  );
}

/** Các ô tạo nên con số của cửa hàng (tổng số ô, ô trống, ô đang dùng), gom theo kiosk. */
export function StoreBoxesDialog({
  title,
  filter,
  lockers,
  onClose,
}: {
  title: string;
  filter: StoreBoxFilter | null;
  lockers: AdminLockerResponse[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={filter !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-lg" data-tour="store-detail-box-list">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("admin.stores.boxList.description")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          {filter !== null && lockers.map((locker) => <LockerBoxes key={locker.id} locker={locker} filter={filter} />)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useTranslation } from "react-i18next";
import { formatDateTime } from "~/lib/datetime";
import { cn } from "~/lib/utils";
import type { AdminOrder, StorageStage } from "~/types/admin/reporting";
import { storageStageOf } from "../storage-utils";

const TONE: Record<StorageStage, string> = {
  AWAITING_RETRIEVAL: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  IN_TRANSIT: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  DELIVERED: "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-400",
  IN_STORAGE: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
};

/** Nhãn giai đoạn + mốc KTV lấy đồ / quầy nhận đồ. */
export function StorageStageBadge({ order }: { order: AdminOrder }) {
  const { t } = useTranslation();
  const stage = storageStageOf(order);
  const storage = order.storage;
  return (
    <div className="space-y-0.5">
      <span className={cn("inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold", TONE[stage])}>
        {t(`admin.storage.stage.${stage}`)}
      </span>
      {stage !== "AWAITING_RETRIEVAL" && storage?.retrievedAt && (
        <p className="text-[11px] text-muted-foreground">
          {t("admin.storage.table.retrievedBy", {
            name: storage.retrievedByName || (storage.retrievedByUserId ? `#${storage.retrievedByUserId}` : "—"),
            time: formatDateTime(storage.retrievedAt),
          })}
        </p>
      )}
      {(stage === "DELIVERED" || stage === "IN_STORAGE") && storage?.deliveredAt && (
        <p className="text-[11px] text-muted-foreground">
          {t("admin.storage.table.deliveredBy", {
            name: storage.deliveredByName || (storage.deliveredByUserId ? `#${storage.deliveredByUserId}` : "—"),
            time: formatDateTime(storage.deliveredAt),
          })}
        </p>
      )}
      {stage === "IN_STORAGE" && storage?.receivedAt && (
        <p className="text-[11px] text-muted-foreground">
          {t("admin.storage.table.receivedBy", {
            name: storage.receivedByName || (storage.receivedByUserId ? `#${storage.receivedByUserId}` : "—"),
            time: formatDateTime(storage.receivedAt),
          })}
        </p>
      )}
    </div>
  );
}

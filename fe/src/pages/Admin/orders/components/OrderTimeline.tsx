import { ArrowRight, CircleDashed, Drone as DroneIcon, User } from "lucide-react";
import { useTranslation } from "react-i18next";
import { MetaBadge, orderStatusMeta } from "~/components/shared/reporting";
import { formatDateTime } from "~/lib/datetime";
import { localizeServerNote } from "~/lib/server-note";
import type { AdminOrderTimelineEntry } from "~/types/admin/reporting";
import { isDroneLogEntry } from "../../drone-orders/journey";
import { HistoryLocation } from "./HistoryLocation";

interface OrderTimelineProps {
  /** `null` khi đang tải hoặc khi lấy từ danh sách (danh sách không trả timeline). */
  timeline: AdminOrderTimelineEntry[] | null | undefined;
}

/**
 * Lịch sử chuyển trạng thái do backend ghi, cũ trước mới sau. Không dựng "các bước
 * lẽ ra phải có": mỗi loại đơn đi một đường khác nhau, nên chỉ hiển thị đúng những
 * gì đã xảy ra.
 *
 * F1-G22 — dòng có ghi chú thì ghi chú (việc đã xảy ra, vd "Drone (mô phỏng) chuyển chặng: …") là tiêu đề đậm,
 * cặp trạng thái từ → sang xuống dòng dưới; việc do drone làm có icon drone thay cho chấm.
 */
export function OrderTimeline({ timeline }: OrderTimelineProps) {
  const { t } = useTranslation();
  if (!timeline || timeline.length === 0) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center">
        <CircleDashed className="h-4 w-4" />
        {t("admin.orders.timeline.empty")}
      </div>
    );
  }

  return (
    <ol className="relative space-y-4 border-l border-border/60 pl-5">
      {timeline.map((entry, index) => {
        const note = entry.note ? localizeServerNote(entry.note) : "";
        const byDrone = isDroneLogEntry(entry.oldStatus, entry.newStatus, entry.locationSource);
        const time = (
          <span className="font-mono text-xs text-muted-foreground ml-auto whitespace-nowrap">
            {formatDateTime(entry.createdAt)}
          </span>
        );
        const statuses = (
          <>
            {entry.oldStatus && (
              <>
                <MetaBadge
                  meta={orderStatusMeta(entry.oldStatus)}
                  hideIcon
                  className="opacity-70"
                />
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              </>
            )}
            <MetaBadge meta={orderStatusMeta(entry.newStatus)} />
          </>
        );
        return (
          <li key={`${entry.createdAt}-${index}`} className="relative">
            {byDrone ? (
              <span
                data-testid="order-timeline-drone-icon"
                className="absolute -left-[31px] top-px flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-amber-700 ring-4 ring-background"
              >
                <DroneIcon className="h-3 w-3" />
              </span>
            ) : (
              <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary/70 ring-4 ring-background" />
            )}

            {note ? (
              <>
                <div className="flex items-start gap-2">
                  <p className="text-sm font-semibold leading-snug">{note}</p>
                  {time}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">{statuses}</div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {statuses}
                {time}
              </div>
            )}

            <div className="mt-1 space-y-0.5">
              {(entry.changedByName || entry.changedByUserId !== null) && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <User className="h-3 w-3 shrink-0" />
                  {entry.changedByName ?? t("admin.orders.timeline.unknownActor")}
                </p>
              )}
              <HistoryLocation
                latitude={entry.latitude}
                longitude={entry.longitude}
                source={entry.locationSource}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

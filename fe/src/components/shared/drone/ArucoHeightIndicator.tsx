import { useTranslation } from "react-i18next";
import { ArrowDownToLine, CheckCircle2, ScanLine } from "lucide-react";
import { cn } from "~/lib/utils";

/**
 * Độ cao tới mã ArUco camera Pi drone đang đo (nhóm `aruco` của telemetry, backend trả kèm API camera).
 * Nắp ô đã mở nhưng drone chỉ nhả hàng khi độ cao tới mã ô đích ≤ `releaseMaxHeightM` (admin cấu hình, mặc định 0,5 m).
 */
export interface ArucoHeightFields {
  /** Pi có gửi nhóm `aruco` (false = Pi chạy drone-iot bản cũ hoặc tắt camera). */
  arucoAvailable?: boolean | null;
  /** Đang thấy mã (số đo còn mới). */
  arucoVisible?: boolean | null;
  arucoMarkerId?: number | null;
  arucoTargetMarkerId?: number | null;
  arucoIsTarget?: boolean | null;
  /** Độ cao camera → mã ArUco (m). */
  arucoHeightM?: number | null;
  /** Đang thấy mã ô đích dưới ngưỡng ⇒ được nhả hàng. */
  arucoHeightOk?: boolean | null;
  /** Ngưỡng nhả hàng (m); 0 = tắt điều kiện độ cao. */
  releaseMaxHeightM?: number | null;
  /** Độ cao lúc drone bắt đầu nhả hàng (m). */
  arucoReleaseHeightM?: number | null;
  arucoDeliveryState?: string | null;
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Tone = "ok" | "high" | "idle";

function useArucoHeight(data: ArucoHeightFields) {
  const { t } = useTranslation();
  const height = data.arucoVisible && data.arucoHeightM != null ? data.arucoHeightM : null;
  const max = data.releaseMaxHeightM ?? 0;
  const counts = height != null && (data.arucoIsTarget || data.arucoTargetMarkerId == null);
  let tone: Tone = "idle";
  let hint: string;
  if (!data.arucoAvailable) {
    hint = t("admin.arucoHeight.noData");
  } else if (height == null) {
    hint = t("admin.arucoHeight.notVisible");
  } else if (max <= 0) {
    hint = t("admin.arucoHeight.disabled");
  } else if (!counts) {
    hint = t("admin.arucoHeight.otherMarker", { id: data.arucoTargetMarkerId });
  } else if (data.arucoHeightOk) {
    tone = "ok";
    hint = t("admin.arucoHeight.ok");
  } else {
    tone = "high";
    hint = t("admin.arucoHeight.tooHigh", { delta: fmt(Math.max(0, height - max)) });
  }
  return {
    height,
    max,
    tone,
    hint,
    value: height == null ? "—" : `${fmt(height)} m`,
    marker: height != null && data.arucoMarkerId != null ? t("admin.arucoHeight.marker", { id: data.arucoMarkerId }) : null,
    threshold: max > 0 ? t("admin.arucoHeight.threshold", { max: fmt(max) }) : null,
  };
}

const toneClass: Record<Tone, string> = {
  ok: "border-emerald-400/70 bg-emerald-600/85 text-white",
  high: "border-amber-300/70 bg-amber-500/90 text-black",
  idle: "border-white/20 bg-black/70 text-white",
};

/** Nhãn nổi trên khung video: độ cao hiện tại + ngưỡng nhả hàng. */
export function ArucoHeightOverlay({ data, className }: { data: ArucoHeightFields; className?: string }) {
  const { t } = useTranslation();
  const view = useArucoHeight(data);
  const Icon = view.tone === "ok" ? CheckCircle2 : view.tone === "high" ? ArrowDownToLine : ScanLine;
  return (
    <div
      className={cn("pointer-events-none rounded-lg border px-3 py-1.5 text-xs shadow-lg backdrop-blur-sm", toneClass[view.tone], className)}
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <Icon className="h-3.5 w-3.5 shrink-0" />
        {t("admin.arucoHeight.title")}: <span className="tabular-nums">{view.value}</span>
        {view.marker && <span className="font-normal opacity-80">· {view.marker}</span>}
      </p>
      <p className="mt-0.5 opacity-90">
        {view.threshold ? `${view.threshold} · ` : ""}
        {view.hint}
      </p>
    </div>
  );
}

/** Ô số đo cạnh khung camera (cùng kiểu các ô Pin / Chế độ bay). */
export function ArucoHeightTile({ data, className }: { data: ArucoHeightFields; className?: string }) {
  const { t } = useTranslation();
  const view = useArucoHeight(data);
  return (
    <div
      className={cn(
        "rounded-lg border p-2",
        view.tone === "ok" ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40"
          : view.tone === "high" ? "border-amber-300 bg-amber-50 dark:bg-amber-950/40" : "bg-muted/30",
        className,
      )}
    >
      <p className="text-muted-foreground">
        <ScanLine className="mr-1 inline h-3 w-3" />
        {t("admin.arucoHeight.title")}
      </p>
      <p className="mt-1 truncate font-medium tabular-nums" title={view.hint}>
        {view.value}
        {view.threshold && <span className="ml-1 font-normal text-muted-foreground">({view.threshold})</span>}
      </p>
      <p className="truncate text-[11px] text-muted-foreground" title={view.hint}>{view.hint}</p>
    </div>
  );
}

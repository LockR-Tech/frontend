import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ExternalLink, FileWarning, CheckCircle2 } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { INSPECTION_ITEM_META, parseChecklistResults } from "./maintenancePhotos";

interface InspectionChecklistResultsProps {
  raw?: string | null;
  createdReportId?: number | null;
  createdReportStatus?: string | null;
  reportBasePath?: string;
  onPhotoClick?: (url: string) => void;
  onNavigateReport?: (reportId: number) => void;
}

const isReportClosed = (status?: string | null) =>
  status === "RESOLVED" || status === "REJECTED" || status === "CLOSED";

/// Biên bản checklist của một lần kiểm tra định kỳ: bản ghi mới là JSON từng mục
/// (PASS/FAIL/NA + ghi chú + ảnh từng mục), bản ghi cũ là văn bản tự do — hiển thị được cả hai.
export function InspectionChecklistResults({
  raw,
  createdReportId,
  createdReportStatus,
  reportBasePath = "/admin/maintenance",
  onPhotoClick,
  onNavigateReport,
}: InspectionChecklistResultsProps) {
  const { t } = useTranslation();
  const parsed = parseChecklistResults(raw);
  if (!parsed) return null;

  if (parsed.kind === "text") {
    return (
      <p className="text-[11px] text-muted-foreground bg-muted/30 p-2 rounded-md">
        <span className="font-semibold text-foreground">{t("admin.maintenance.photos.inspection.legacyChecklist")} </span>
        {parsed.text}
      </p>
    );
  }

  const closed = isReportClosed(createdReportStatus);

  return (
    <ul className="space-y-1.5">
      {parsed.items.map((item, idx) => {
        const meta = INSPECTION_ITEM_META[item.result];
        const isFail = item.result === "FAIL";
        return (
          <li
            key={`${item.label}-${idx}`}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] space-y-1.5 ${
              isFail ? "border-rose-200 bg-rose-50/40" : "border-border/50 bg-background/70"
            }`}
          >
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Badge variant="outline" className={`shrink-0 text-[10px] font-semibold ${meta?.cls ?? ""}`}>
                  {meta?.label ?? item.result}
                </Badge>
                <span className="text-foreground leading-relaxed">
                  <span className="font-medium">{item.label}</span>
                  {item.note && <span className="text-muted-foreground"> — {item.note}</span>}
                </span>
              </div>

              {isFail && createdReportId != null && (
                <Link
                  to={`${reportBasePath}?reportId=${createdReportId}`}
                  onClick={() => onNavigateReport?.(createdReportId)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 transition-colors ${
                    closed
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                      : "bg-rose-100/90 text-rose-800 border-rose-300 hover:bg-rose-200/80"
                  }`}
                >
                  {closed ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  ) : (
                    <FileWarning className="w-3 h-3 shrink-0" />
                  )}
                  <span>
                    {closed
                      ? `Phiếu sự cố RPT-${createdReportId} (Đã xử lý)`
                      : `Đã mở phiếu sự cố RPT-${createdReportId}`}
                  </span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </Link>
              )}
            </div>

            {item.photoUrls && item.photoUrls.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pl-1">
                {item.photoUrls.map((photo, pIdx) => (
                  <button
                    key={pIdx}
                    type="button"
                    onClick={() => onPhotoClick?.(photo)}
                    className="relative w-11 h-11 rounded-md overflow-hidden border border-border/70 group hover:opacity-90 cursor-pointer"
                  >
                    <img
                      src={photo}
                      alt={t("common.photoNumber", { index: pIdx + 1 })}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <ExternalLink className="w-3 h-3 text-white" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

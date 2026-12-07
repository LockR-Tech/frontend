import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Workflow } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/** Nút "Xem quy trình xử lý" đặt ngay tại trang có tình huống (F3-G24): mở /admin/quy-trinh#<mã> đúng sơ đồ.
 *  `process` phải có trong public/onboarding/processes.json (tests/processes-content.test.mjs kiểm). */
export function ProcessLink({
  process,
  className,
  "data-tour": tour,
}: {
  process: string;
  className?: string;
  /** Neo hướng dẫn — ghi thẳng `data-tour="…"` ở chỗ dùng để test quét neo thấy. */
  "data-tour"?: string;
}) {
  const { t } = useTranslation();
  return (
    <Button asChild variant="outline" size="sm" className={cn("gap-1.5", className)}>
      <Link to={`/admin/quy-trinh#${process}`} data-tour={tour} data-process={process}>
        <Workflow className="h-4 w-4" />
        {t("processes.viewProcess")}
      </Link>
    </Button>
  );
}

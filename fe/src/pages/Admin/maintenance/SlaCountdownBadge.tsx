import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Clock, AlertTriangle } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { parseBackendDateTime } from "~/lib/datetime";

interface SlaCountdownBadgeProps {
  slaDueAt?: string | Date | null;
  createdAt?: string | Date | null;
  slaHours?: number;
  status?: string;
  className?: string;
}

export function SlaCountdownBadge({
  slaDueAt,
  createdAt,
  slaHours = 4,
  status,
  className = "",
}: SlaCountdownBadgeProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());

  // Phiếu đã đóng (hoàn tất hoặc bị từ chối) không còn tính SLA.
  const closed = status === "RESOLVED" || status === "REJECTED";

  useEffect(() => {
    if (closed) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [closed]);

  if (closed) return null;

  let targetTime: number | null = null;
  if (slaDueAt) {
    const d = parseBackendDateTime(slaDueAt);
    if (d) targetTime = d.getTime();
  }
  if (!targetTime && createdAt) {
    const c = parseBackendDateTime(createdAt);
    if (c) targetTime = c.getTime() + slaHours * 3600 * 1000;
  }
  if (!targetTime) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const diffMs = targetTime - now;

  if (diffMs > 0) {
    const totalSec = Math.floor(diffMs / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return (
      <Badge
        variant="outline"
        className={`bg-emerald-50 text-emerald-700 border-emerald-300 font-mono text-xs gap-1 py-0.5 shadow-2xs ${className}`}
      >
        <Clock className="w-3 h-3 text-emerald-600 animate-pulse" />
        {t("admin.maintenance.sla.remaining", { time: `${pad(h)}:${pad(m)}:${pad(s)}` })}
      </Badge>
    );
  } else {
    const totalSec = Math.floor(Math.abs(diffMs) / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return (
      <Badge
        variant="outline"
        className={`bg-rose-50 text-rose-700 border-rose-300 font-mono text-xs gap-1 py-0.5 shadow-2xs ${className}`}
      >
        <AlertTriangle className="w-3 h-3 text-rose-600 animate-pulse" />
        {t("admin.maintenance.sla.overdueBy", { time: `${pad(h)}:${pad(m)}:${pad(s)}` })}
      </Badge>
    );
  }
}

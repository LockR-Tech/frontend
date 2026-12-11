import { useState } from "react";
import { DeletedTag } from "~/components/shared/DeletedTag";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildRefundIncidentPath,
  buildRefundOrderPath,
  buildRefundUserPath,
  compensationIncidentCode,
} from "~/lib/refund-history";
import { EMPTY_VALUE } from "~/lib/report-format";
import { cn } from "~/lib/utils";
import type { AdminRefund } from "~/types/admin/reporting";

interface RefundOrderLinkProps {
  orderId?: number | null;
  order?: AdminRefund["order"];
  className?: string;
  onNavigate?: () => void;
}

export function RefundOrderLink({
  orderId,
  order,
  className,
  onNavigate,
}: RefundOrderLinkProps) {
  const { t } = useTranslation();
  const targetId = order?.id ?? orderId;
  const path = buildRefundOrderPath({ orderId: targetId ?? null, order: order ?? null });
  if (!path || !targetId) {
    return <span className="text-xs text-muted-foreground">{EMPTY_VALUE}</span>;
  }
  const label = order?.orderCode ?? t("admin.orders.orderNumber", { id: targetId });
  return (
    <Link
      to={path}
      onClick={onNavigate}
      title={t("admin.refunds.page.table.viewOrderDetail")}
      className={cn(
        "inline-flex items-center gap-1 font-mono text-xs font-semibold text-primary hover:underline",
        className,
      )}
    >
      <span>{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0 opacity-65" />
    </Link>
  );
}

interface RefundUserLinkProps {
  userId?: number | null;
  fullName?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  /** Tài khoản đã xoá: vẫn hiện tên cũ kèm nhãn "Đã xoá" (hồ sơ mở ở chế độ chỉ xem). */
  deleted?: boolean | null;
  showId?: boolean;
  compact?: boolean;
  dense?: boolean;
  className?: string;
  onNavigate?: () => void;
}

export function RefundUserLink({
  userId,
  fullName,
  phoneNumber,
  email,
  deleted = false,
  showId = false,
  compact = false,
  dense = false,
  className,
  onNavigate,
}: RefundUserLinkProps) {
  const { t } = useTranslation();
  const path = buildRefundUserPath(userId);
  const displayName = fullName?.trim() || (userId ? t("admin.orders.lookup.name") : EMPTY_VALUE);

  const content = compact ? (
    <span className="inline-flex items-center gap-1">
      <span>{displayName}</span>
      {deleted ? <DeletedTag /> : null}
      {showId && userId ? (
        <span className="font-mono text-[11px] text-muted-foreground">#{userId}</span>
      ) : null}
      {phoneNumber ? (
        <span className="font-mono text-[11px] text-muted-foreground">({phoneNumber})</span>
      ) : null}
      {path ? <ExternalLink className="h-3 w-3 shrink-0 opacity-65" /> : null}
    </span>
  ) : (
    <div className="min-w-0" title={displayName}>
      <p
        className={cn(
          "font-medium truncate inline-flex items-center gap-1 max-w-full",
          dense ? "text-xs" : "text-sm",
        )}
      >
        <span className="truncate">{displayName}</span>
        {deleted ? <DeletedTag /> : null}
        {path ? <ExternalLink className="h-3 w-3 shrink-0 opacity-60" /> : null}
      </p>
      <p
        className={cn(
          "text-muted-foreground font-mono truncate",
          dense ? "text-[10px]" : "text-[11px]",
        )}
      >
        {[showId && userId ? `#${userId}` : null, phoneNumber || email || EMPTY_VALUE]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );

  if (!path) {
    return <div className={cn("min-w-0", className)}>{content}</div>;
  }

  return (
    <Link
      to={path}
      onClick={onNavigate}
      title={t("admin.refunds.page.links.viewUserDetail")}
      className={cn(
        "text-left hover:text-primary transition-colors group",
        compact && "inline-flex items-center text-primary hover:underline font-medium",
        className,
      )}
    >
      {content}
    </Link>
  );
}

interface RefundPaymentButtonProps {
  paymentId: number;
  referenceId?: string | null;
  onOpenPayment: (paymentId: number) => void;
  className?: string;
}

export function RefundPaymentButton({
  paymentId,
  referenceId,
  onOpenPayment,
  className,
}: RefundPaymentButtonProps) {
  const { t } = useTranslation();
  const label = referenceId || t("admin.payments.refund.table.paymentRef", { id: paymentId });
  return (
    <button
      type="button"
      onClick={() => onOpenPayment(paymentId)}
      title={`${t("admin.refunds.page.links.viewPaymentDetail")}: ${label}`}
      className={cn(
        "inline-flex items-center gap-1 font-mono text-[11px] font-medium text-primary hover:underline cursor-pointer min-w-0",
        className,
      )}
    >
      <CreditCard className="h-3 w-3 shrink-0 opacity-70" />
      <span className="truncate">{label}</span>
      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
    </button>
  );
}

interface RefundIncidentLinkProps {
  reason?: string | null;
  orderCode?: string | null;
  onNavigate?: () => void;
  className?: string;
}

export function RefundIncidentLink({
  reason,
  orderCode,
  onNavigate,
  className,
}: RefundIncidentLinkProps) {
  const { t } = useTranslation();
  const code = compensationIncidentCode(reason);
  const path = buildRefundIncidentPath(code, orderCode);
  if (!code || !path) return null;

  return (
    <Link
      to={path}
      onClick={onNavigate}
      title={t("admin.refunds.page.links.viewIncidentDetail")}
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[10px] font-mono font-semibold transition-colors",
        className,
      )}
    >
      <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
      <span>{code}</span>
      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-65" />
    </Link>
  );
}

interface CopyableCodeProps {
  value?: string | null;
  fallback?: string;
  className?: string;
}

export function CopyableCode({ value, fallback = EMPTY_VALUE, className }: CopyableCodeProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  if (!value) {
    return <span className="text-muted-foreground italic">{fallback}</span>;
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    toast.success(t("admin.refunds.page.table.copied", { text: value }));
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={t("admin.refunds.page.links.copyCode")}
      className={cn(
        "inline-flex items-center gap-1 font-mono font-semibold text-foreground hover:text-primary cursor-pointer",
        className,
      )}
    >
      <span>{value}</span>
      {copied ? (
        <Check className="h-3 w-3 text-emerald-600 shrink-0" />
      ) : (
        <Copy className="h-3 w-3 opacity-55 shrink-0" />
      )}
    </button>
  );
}

export function UserProfilePill({
  userId,
  onNavigate,
}: {
  userId: number | null;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const path = buildRefundUserPath(userId);
  if (!path || !userId) return null;
  return (
    <Link
      to={path}
      onClick={onNavigate}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/5 transition-colors"
    >
      <UserIcon className="h-3.5 w-3.5" />
      <span>{t("admin.refunds.page.historyUsers.openUserProfile")}</span>
      <ExternalLink className="h-3 w-3 opacity-65" />
    </Link>
  );
}

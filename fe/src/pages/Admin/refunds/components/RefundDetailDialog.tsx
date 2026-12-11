import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CreditCard,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Package,
  ReceiptText,
  ZoomIn,
} from "lucide-react";
import { MetaBadge, refundStatusMeta } from "~/components/shared/reporting";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { formatDateTime } from "~/lib/datetime";
import {
  cleanReason,
  cleanTransferRef,
  compensationIncidentCode,
  formatRefundPercent,
  getAdminProof,
  getCustomerAttachment,
  getRefundRateInfo,
} from "~/lib/refund-history";
import { EMPTY_VALUE, formatCurrency } from "~/lib/report-format";
import { cn } from "~/lib/utils";
import type { AdminRefund } from "~/types/admin/reporting";
import {
  CopyableCode,
  RefundIncidentLink,
  RefundOrderLink,
  RefundPaymentButton,
  RefundUserLink,
} from "./RefundEntityLinks";

interface RefundDetailDialogProps {
  refund: AdminRefund | null;
  onClose: () => void;
  onOpenPayment: (paymentId: number) => void;
}

function DetailRow({
  label,
  children,
  alignTop = false,
}: {
  label: string;
  children: React.ReactNode;
  alignTop?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex justify-between gap-3 py-1.5 border-b border-border/40 last:border-b-0",
        alignTop ? "items-start" : "items-center",
      )}
    >
      <span className="text-muted-foreground shrink-0">{label}</span>
      <div className="min-w-0 text-right">{children}</div>
    </div>
  );
}

export function RefundDetailDialog({
  refund,
  onClose,
  onOpenPayment,
}: RefundDetailDialogProps) {
  const { t } = useTranslation();
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);

  const customerProof = getCustomerAttachment(refund);
  const adminProof = getAdminProof(refund);
  const cleanedReason = cleanReason(refund?.reason);
  const cleanedRef = cleanTransferRef(refund?.bankTransferRef);
  const incidentCode = compensationIncidentCode(refund?.reason);
  const rateInfo = getRefundRateInfo(refund);
  const pctLabel = formatRefundPercent(rateInfo.percent);
  const isRejected = refund?.status === "REJECTED";
  const isCompleted = refund?.status === "COMPLETED";

  const heroAccentClass = isRejected
    ? "border-rose-200/80 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/20"
    : isCompleted
      ? "border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
      : "border-amber-200/80 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/20";

  const amountColorClass = isRejected
    ? "text-rose-600 dark:text-rose-400"
    : "text-emerald-600 dark:text-emerald-400";

  return (
    <>
      <Dialog open={!!refund} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-3xl w-[95vw] max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="shrink-0 px-6 pt-5 pb-4 pr-12 border-b border-border/60 bg-card space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <ReceiptText className="h-4 w-4" />
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                {t("admin.payments.refund.detail.title", { id: refund?.id ?? "" })}
              </DialogTitle>
              {refund && <MetaBadge meta={refundStatusMeta(refund.status)} />}
              {rateInfo.isCompensation && (
                <Badge
                  variant="outline"
                  className="bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 text-[11px] font-semibold"
                >
                  {t("admin.refunds.page.detail.compensationDropBadge")}
                </Badge>
              )}
            </div>

            {refund && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground sm:pl-[42px]">
                <span className="inline-flex items-center gap-1.5">
                  <span>{t("admin.payments.detail.refundTxnId")}:</span>
                  <CopyableCode value={refund.transactionId || `RF-${refund.id}`} />
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <CalendarClock className="h-3.5 w-3.5 opacity-70" />
                  <span>{formatDateTime(refund.requestedAt)}</span>
                </span>
              </div>
            )}
          </DialogHeader>

          {refund && (
            <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4 text-xs">
              {/* Hero summary: refund amount, percentage and base order value */}
              <div className={cn("rounded-xl border p-4", heroAccentClass)}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        {t("admin.payments.refund.table.amount")}
                      </span>
                      {pctLabel && (
                        <Badge
                          variant="outline"
                          className="bg-emerald-100/80 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 text-[11px] font-mono font-semibold py-0 px-2"
                        >
                          {t("admin.refunds.page.refundPercentBadge", { pct: pctLabel })}
                        </Badge>
                      )}
                    </div>
                    <p className={cn("font-mono text-2xl sm:text-3xl font-bold tracking-tight tabular-nums", amountColorClass)}>
                      {formatCurrency(refund.amount)}
                    </p>
                    {pctLabel && (
                      <p className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        {rateInfo.baseAmount != null
                          ? t("admin.refunds.page.refundPercentValue", {
                              pct: pctLabel,
                              amount: formatCurrency(refund.amount),
                              base: formatCurrency(rateInfo.baseAmount),
                            })
                          : `${t("admin.refunds.page.refundPercentRowLabel")} ${pctLabel}`}
                      </p>
                    )}
                  </div>

                  {rateInfo.baseAmount != null && (
                    <div className="sm:text-right rounded-lg bg-background/85 border border-border/70 px-3.5 py-2.5 shrink-0 space-y-0.5">
                      <p className="text-[11px] text-muted-foreground">
                        {t(`admin.refunds.page.baseKind.${rateInfo.baseKind ?? "paidAmount"}`)}
                      </p>
                      <p className="font-mono text-sm font-bold text-foreground tabular-nums">
                        {formatCurrency(rateInfo.baseAmount)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Highlighted rejection reason if rejected */}
              {refund.rejectionReason && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30 p-3.5 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-rose-700 dark:text-rose-300">
                      {t("admin.payments.rejectionReason")}
                    </p>
                    <p className="text-rose-700/90 dark:text-rose-200 leading-relaxed">
                      {refund.rejectionReason}
                    </p>
                  </div>
                </div>
              )}

              {/* 2-column detail grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5" data-tour="refund-detail-info">
                <section className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1.5">
                  <h4 className="font-semibold text-foreground flex items-center gap-1.5 pb-1.5 border-b border-border/60">
                    <Package className="h-3.5 w-3.5 text-primary" />
                    <span>{t("admin.refunds.page.detail.orderSectionTitle")}</span>
                  </h4>

                  <DetailRow label={t("admin.refunds.page.detail.orderCode")}>
                    <RefundOrderLink
                      orderId={refund.orderId}
                      order={refund.order}
                      onNavigate={onClose}
                    />
                  </DetailRow>

                  <DetailRow label={`${t("admin.users.activity.paymentCode")}:`}>
                    <RefundPaymentButton
                      paymentId={refund.paymentId}
                      referenceId={refund.paymentReferenceId}
                      onOpenPayment={onOpenPayment}
                      className="text-xs"
                    />
                  </DetailRow>

                  <DetailRow label={`${t("common.customer")}:`}>
                    <RefundUserLink
                      userId={refund.userId}
                      fullName={refund.customer?.fullName}

                      deleted={refund.customer?.deleted}
                      phoneNumber={refund.customer?.phoneNumber}
                      compact
                      onNavigate={onClose}
                    />
                  </DetailRow>

                  {refund.processedByUserId && (
                    <DetailRow label={`${t("admin.payments.detail.processedBy")}:`}>
                      <RefundUserLink
                        userId={refund.processedByUserId}
                        fullName={refund.processedBy?.fullName}

                        deleted={refund.processedBy?.deleted}
                        compact
                        onNavigate={onClose}
                      />
                    </DetailRow>
                  )}

                  <DetailRow label={t("admin.refunds.page.detail.requestedAt")}>
                    <span className="font-mono text-foreground">{formatDateTime(refund.requestedAt)}</span>
                  </DetailRow>

                  {refund.processedAt && (
                    <DetailRow label={t("admin.refunds.page.detail.processedAt")}>
                      <span className="font-mono text-foreground">{formatDateTime(refund.processedAt)}</span>
                    </DetailRow>
                  )}
                </section>

                <section className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1.5">
                  <h4 className="font-semibold text-foreground flex items-center gap-1.5 pb-1.5 border-b border-border/60">
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                    <span>{t("admin.refunds.page.detail.bankSectionTitle")}</span>
                  </h4>

                  <DetailRow label={`${t("admin.payments.refund.detail.receivingBank")}:`} alignTop>
                    <span className="font-semibold text-foreground break-words">
                      {refund.bankName || refund.bankCode
                        ? `${refund.bankName ?? ""}${refund.bankCode ? ` (${refund.bankCode})` : ""}`
                        : EMPTY_VALUE}
                    </span>
                  </DetailRow>

                  <DetailRow label={`${t("admin.payments.bank.accountNumber")}:`}>
                    <CopyableCode value={refund.accountNumber} />
                  </DetailRow>

                  <DetailRow label={`${t("admin.payments.bank.accountHolder")}:`} alignTop>
                    <span className="font-semibold uppercase text-foreground break-words">
                      {refund.accountHolderName || EMPTY_VALUE}
                    </span>
                  </DetailRow>

                  <DetailRow label={t("admin.refunds.page.detail.bankTransferRef")}>
                    <CopyableCode
                      value={cleanedRef || null}
                      fallback={t("admin.refunds.page.detail.noTransferRef")}
                      className="text-emerald-600 dark:text-emerald-400"
                    />
                  </DetailRow>
                </section>
              </div>

              {/* Refund reason callout */}
              <section
                className="rounded-xl border border-border/80 bg-card p-3.5 space-y-2"
                data-tour="refund-detail-reason"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    <span>{t("admin.refunds.page.refundReasonLabel")}</span>
                  </h4>
                  {incidentCode && (
                    <RefundIncidentLink
                      reason={refund.reason}
                      orderCode={refund.order?.orderCode}
                      onNavigate={onClose}
                    />
                  )}
                </div>
                <div className="rounded-lg bg-muted/50 border border-border/60 px-3.5 py-2.5 text-[13px] font-medium text-foreground leading-relaxed whitespace-pre-wrap">
                  {cleanedReason || EMPTY_VALUE}
                </div>
              </section>

              {/* Proof images side-by-side */}
              <div className="space-y-2">
                <h4 className="font-semibold text-foreground flex items-center gap-1.5 px-0.5">
                  <ImageIcon className="h-3.5 w-3.5 text-primary" />
                  <span>{t("admin.refunds.page.detail.proofSectionTitle")}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {customerProof ? (
                    <div
                      className="rounded-xl border border-border/80 bg-card p-3 flex flex-col gap-2"
                      data-tour="refund-detail-customer-proof"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{t("admin.refunds.page.detail.customerProof")}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingProofUrl(customerProof)}
                          className="text-primary hover:underline text-[11px] inline-flex items-center gap-1 font-semibold cursor-pointer"
                        >
                          <ZoomIn className="w-3 h-3" />
                          {t("admin.refunds.page.zoom")}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingProofUrl(customerProof)}
                        className="group relative rounded-lg overflow-hidden border border-border/60 bg-muted/30 flex items-center justify-center h-44 w-full cursor-pointer"
                      >
                        <img
                          src={customerProof}
                          alt={t("admin.refunds.page.detail.customerProof")}
                          className="max-h-full max-w-full object-contain group-hover:scale-[1.02] transition-transform"
                        />
                      </button>
                    </div>
                  ) : (
                    <div
                      className="rounded-xl border border-dashed border-border/80 bg-muted/25 p-4 flex flex-col items-center justify-center text-center min-h-[120px] gap-1.5 text-muted-foreground"
                      data-tour="refund-detail-customer-proof"
                    >
                      <ImageIcon className="w-5 h-5 opacity-40" />
                      <span className="font-medium text-foreground/75">
                        {t("admin.refunds.page.detail.customerProof")}
                      </span>
                      <span className="text-[11px] italic">
                        {t("admin.refunds.page.detail.noCustomerProof")}
                      </span>
                    </div>
                  )}

                  {adminProof ? (
                    <div
                      className="rounded-xl border border-border/80 bg-card p-3 flex flex-col gap-2"
                      data-tour="refund-detail-transfer-proof"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{t("admin.refunds.page.transferProof")}</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingProofUrl(adminProof)}
                            className="text-primary hover:underline text-[11px] inline-flex items-center gap-1 font-semibold cursor-pointer"
                          >
                            <ZoomIn className="w-3 h-3" />
                            {t("admin.refunds.page.zoom")}
                          </button>
                          <a
                            href={adminProof}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted-foreground hover:text-foreground text-[11px] inline-flex items-center gap-1 font-medium"
                          >
                            <ExternalLink className="w-3 h-3" />
                            {t("admin.refunds.page.detail.openOriginal")}
                          </a>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingProofUrl(adminProof)}
                        className="group relative rounded-lg overflow-hidden border border-border/60 bg-muted/30 flex items-center justify-center h-44 w-full cursor-pointer"
                      >
                        <img
                          src={adminProof}
                          alt={t("admin.refunds.page.transferProof")}
                          className="max-h-full max-w-full object-contain group-hover:scale-[1.02] transition-transform"
                        />
                      </button>
                    </div>
                  ) : (
                    <div
                      className="rounded-xl border border-dashed border-border/80 bg-muted/25 p-4 flex flex-col items-center justify-center text-center min-h-[120px] gap-1.5 text-muted-foreground"
                      data-tour="refund-detail-transfer-proof"
                    >
                      <ImageIcon className="w-5 h-5 opacity-40" />
                      <span className="font-medium text-foreground/75">
                        {t("admin.refunds.page.transferProof")}
                      </span>
                      <span className="text-[11px] italic">
                        {t("admin.refunds.page.detail.noTransferProof")}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="shrink-0 px-6 py-3.5 border-t border-border/60 bg-muted/20 flex flex-row items-center justify-between sm:justify-between gap-2">
            {refund ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-xs gap-1.5 text-primary"
                onClick={() => onOpenPayment(refund.paymentId)}
              >
                <CreditCard className="w-3.5 h-3.5" />
                {t("admin.refunds.page.links.viewPaymentDetail")}
              </Button>
            ) : (
              <span />
            )}
            <Button type="button" variant="outline" size="sm" className="h-8 px-4 text-xs" onClick={onClose}>
              {t("button.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingProofUrl} onOpenChange={() => setViewingProofUrl(null)}>
        <DialogContent className="sm:max-w-3xl p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-primary" />
              {t("admin.refunds.page.lightbox.title")}
            </DialogTitle>
          </DialogHeader>
          {viewingProofUrl && (
            <div className="relative rounded-lg overflow-hidden border border-border bg-black/95 flex items-center justify-center min-h-[300px] max-h-[75vh]">
              <img
                src={viewingProofUrl}
                alt={t("admin.refunds.page.lightbox.alt")}
                className="max-h-[72vh] w-auto max-w-full object-contain"
              />
            </div>
          )}
          <DialogFooter className="flex justify-between items-center sm:justify-between">
            <span className="text-[11px] text-muted-foreground">
              {t("admin.refunds.page.lightbox.caption")}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setViewingProofUrl(null)}
            >
              {t("button.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

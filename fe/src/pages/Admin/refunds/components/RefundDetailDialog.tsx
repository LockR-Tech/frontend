import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink, Image as ImageIcon } from "lucide-react";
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
  getAdminProof,
  getCustomerAttachment,
} from "~/lib/refund-history";
import { EMPTY_VALUE, formatCurrency } from "~/lib/report-format";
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

  return (
    <>
      <Dialog open={!!refund} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t("admin.payments.refund.detail.title", { id: refund?.id ?? "" })}
            </DialogTitle>
          </DialogHeader>

          {refund && (
            <div className="space-y-3.5 py-1 text-xs">
              <div
                className="bg-muted/60 p-3.5 rounded-xl space-y-2.5 border border-border/60"
                data-tour="refund-detail-info"
              >
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("common.status")}:</span>
                  <MetaBadge meta={refundStatusMeta(refund.status)} />
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.orderCode")}</span>
                  <RefundOrderLink
                    orderId={refund.orderId}
                    order={refund.order}
                    onNavigate={onClose}
                  />
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{t("admin.users.activity.paymentCode")}:</span>
                  <RefundPaymentButton
                    paymentId={refund.paymentId}
                    referenceId={refund.paymentReferenceId}
                    onOpenPayment={onOpenPayment}
                    className="text-xs"
                  />
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{t("admin.payments.detail.refundTxnId")}:</span>
                  <CopyableCode value={refund.transactionId || `RF-${refund.id}`} />
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{t("common.customer")}:</span>
                  <RefundUserLink
                    userId={refund.userId}
                    fullName={refund.customer?.fullName}
                    phoneNumber={refund.customer?.phoneNumber}
                    compact
                    onNavigate={onClose}
                  />
                </div>

                {refund.processedByUserId && (
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-muted-foreground">{t("admin.payments.detail.processedBy")}:</span>
                    <RefundUserLink
                      userId={refund.processedByUserId}
                      fullName={refund.processedBy?.fullName}
                      compact
                      onNavigate={onClose}
                    />
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.payments.refund.table.amount")}:</span>
                  <span className="font-mono font-bold text-base text-emerald-600">
                    {formatCurrency(refund.amount)}
                  </span>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{t("admin.payments.refund.detail.receivingBank")}:</span>
                  <span className="font-semibold text-foreground text-right">
                    {refund.bankName || refund.bankCode
                      ? `${refund.bankName ?? ""}${refund.bankCode ? ` (${refund.bankCode})` : ""}`
                      : EMPTY_VALUE}
                  </span>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{t("admin.payments.bank.accountNumber")}:</span>
                  <CopyableCode value={refund.accountNumber} />
                </div>

                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{t("admin.payments.bank.accountHolder")}:</span>
                  <span className="font-semibold uppercase text-foreground">
                    {refund.accountHolderName || EMPTY_VALUE}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.bankTransferRef")}</span>
                  <CopyableCode
                    value={cleanedRef || null}
                    fallback={t("admin.refunds.page.detail.noTransferRef")}
                    className="text-emerald-600"
                  />
                </div>

                {refund.rejectionReason && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{t("admin.payments.rejectionReason")}:</span>
                    <span className="text-rose-600 font-medium text-right">
                      {refund.rejectionReason}
                    </span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.requestedAt")}</span>
                  <span className="font-mono">{formatDateTime(refund.requestedAt)}</span>
                </div>

                {refund.processedAt && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.refunds.page.detail.processedAt")}</span>
                    <span className="font-mono">{formatDateTime(refund.processedAt)}</span>
                  </div>
                )}

                <div className="pt-2 border-t border-border/40 space-y-1.5" data-tour="refund-detail-reason">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-muted-foreground font-medium">
                      {t("admin.payments.refund.detail.originalReason")}:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {incidentCode ? (
                        <RefundIncidentLink
                          reason={refund.reason}
                          orderCode={refund.order?.orderCode}
                          onNavigate={onClose}
                        />
                      ) : (
                        cleanedReason.includes("[Bồi thường sự cố") && (
                          <Badge
                            variant="outline"
                            className="bg-rose-50 text-rose-700 border-rose-300 text-[10px] py-0 px-1.5 font-semibold"
                          >
                            {t("admin.refunds.page.detail.compensationDropBadge")}
                          </Badge>
                        )
                      )}
                    </div>
                  </div>
                  <p className="p-2.5 rounded-lg bg-background border border-border/60 text-foreground/90 italic leading-relaxed whitespace-pre-wrap">
                    {cleanedReason ? `"${cleanedReason}"` : EMPTY_VALUE}
                  </p>
                </div>
              </div>

              {customerProof ? (
                <div
                  className="space-y-1.5 p-3 rounded-xl bg-card border border-border/80"
                  data-tour="refund-detail-customer-proof"
                >
                  <span className="font-semibold text-foreground flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-blue-600">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {t("admin.refunds.page.detail.customerProof")}:
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingProofUrl(customerProof)}
                      className="text-primary hover:underline text-[11px] flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {t("admin.refunds.page.zoom")}
                    </button>
                  </span>
                  <div className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30">
                    <img
                      src={customerProof}
                      alt={t("admin.refunds.page.detail.customerProof")}
                      className="w-full max-h-64 object-contain rounded-md bg-white cursor-pointer hover:opacity-95 transition-opacity"
                      onClick={() => setViewingProofUrl(customerProof)}
                    />
                  </div>
                </div>
              ) : (
                <div
                  className="p-3 rounded-lg bg-muted/40 text-muted-foreground text-center text-[11px] italic"
                  data-tour="refund-detail-customer-proof"
                >
                  {t("admin.refunds.page.detail.noCustomerProof")}
                </div>
              )}

              {adminProof ? (
                <div
                  className="space-y-1.5 p-3 rounded-xl bg-card border border-border/80"
                  data-tour="refund-detail-transfer-proof"
                >
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-primary" />
                    {t("admin.refunds.page.transferProof")}:
                  </span>
                  <div className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30">
                    <img
                      src={adminProof}
                      alt={t("admin.refunds.page.transferProof")}
                      className="w-full max-h-64 object-contain rounded-md bg-white cursor-pointer hover:opacity-95 transition-opacity"
                      onClick={() => setViewingProofUrl(adminProof)}
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1" asChild>
                      <a href={adminProof} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-3.5 h-3.5" />
                        {t("admin.refunds.page.detail.openOriginal")}
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  className="p-3 rounded-lg bg-muted/40 text-muted-foreground text-center text-[11px] italic"
                  data-tour="refund-detail-transfer-proof"
                >
                  {t("admin.refunds.page.detail.noTransferProof")}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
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

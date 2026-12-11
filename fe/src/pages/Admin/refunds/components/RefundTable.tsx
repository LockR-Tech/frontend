import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Building2,
  CreditCard,
  User,
  AlertTriangle,
  Loader2,
  QrCode,
  ExternalLink,
  Copy,
  Check,
  Upload,
  Image as ImageIcon,
  Trash2,
  Eye,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { Trans, useTranslation } from "react-i18next";
import { DataTable } from "~/components/shared/data-table";
import { AlertDot } from "~/components/shared/AlertDot";
import {
  DateRangeFilter,
  MetaBadge,
  ReportErrorState,
  refundStatusMeta,
} from "~/components/shared/reporting";
import {
  useGetAdminRefundsQuery,
  useApproveRefundMutation,
  useRejectRefundMutation,
} from "~/stores/apis/admin/payments";
import { useGetBusinessSettingsQuery } from "~/stores/apis/admin/businessSettings";
import { useImageUpload } from "~/hooks/useImageUpload";
import { formatDateTime } from "~/lib/datetime";
import { cn } from "~/lib/utils";
import {
  cleanReason,
  cleanTransferRef,
  compensationIncidentCode,
  formatRefundPercent,
  getCustomerAttachment,
  getRefundRateInfo,
} from "~/lib/refund-history";
import { EMPTY_VALUE, formatCurrency, formatNumber } from "~/lib/report-format";
import type { AdminRefund } from "~/types/admin/reporting";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Badge } from "~/components/ui/badge";
import { PaymentDetailModal } from "~/pages/Admin/payments/components/PaymentDetailModal";
import { RefundDetailDialog } from "./RefundDetailDialog";
import {
  CopyableCode,
  RefundIncidentLink,
  RefundOrderLink,
  RefundPaymentButton,
  RefundUserLink,
} from "./RefundEntityLinks";

const columnHelper = createColumnHelper<AdminRefund>();

/** Quy tắc payment-service: bật thì backend từ chối duyệt hoàn (TRANSFER_REF_REQUIRED) khi thiếu mã GD. */
const REQUIRE_TRANSFER_REF_KEY = "app.payment.refund-require-transfer-ref";

const STATUS_TABS = [
  { key: "ALL", labelKey: "common.all" },
  { key: "PENDING", labelKey: "admin.payments.review.pending" },
  { key: "COMPLETED", labelKey: "admin.payments.refund.status.completed" },
  { key: "REJECTED", labelKey: "admin.payments.review.rejected" },
] as const;

interface RefundTableProps {
  statusFilter?: string;
  onStatusFilterChange?: (status: string) => void;
  pendingCount?: number;
}

/// Nội dung chuyển khoản: bồi thường ghi mã sự cố, hoàn tiền ghi mã đơn.
function transferContentOf(refund: AdminRefund): string {
  const incident = compensationIncidentCode(refund.reason);
  return incident ? `BOITHUONG ${incident}` : `HOANTIEN ${refund.order?.orderCode || refund.id}`;
}

export function RefundTable({
  statusFilter: controlledStatus,
  onStatusFilterChange,
  pendingCount,
}: RefundTableProps = {}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [internalStatus, setInternalStatus] = useState<string>("ALL");
  const [range, setRange] = useState({ from: "", to: "" });
  const [detailPaymentId, setDetailPaymentId] = useState<number | null>(null);

  const [searchParams] = useSearchParams();
  const requestedOrderId = Number(searchParams.get("orderId"));
  const orderId = Number.isSafeInteger(requestedOrderId) && requestedOrderId > 0 ? requestedOrderId : undefined;
  const statusFilter = controlledStatus ?? internalStatus;

  useEffect(() => {
    setPage(0);
  }, [controlledStatus]);

  // State cho Modal Duyệt / Từ chối / Chi tiết
  const [selectedRefund, setSelectedRefund] = useState<AdminRefund | null>(null);
  const [actionType, setActionType] = useState<"APPROVE" | "REJECT" | "DETAIL" | null>(null);
  const [bankTransferRef, setBankTransferRef] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  // Quản lý ảnh minh chứng chuyển khoản khi duyệt
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { upload, isUploading: isCloudinaryUploading } = useImageUpload("REPORT_EVIDENCE");
  const [isSubmittingApproval, setIsSubmittingApproval] = useState(false);

  const [approveRefund] = useApproveRefundMutation();
  const [rejectRefund, { isLoading: isRejecting }] = useRejectRefundMutation();

  const queryParams = useMemo(
    () => ({
      orderId,
      page,
      size: pageSize,
      sort: "requestedAt,desc",
      ...(statusFilter !== "ALL" ? { status: [statusFilter] } : {}),
      ...(range.from ? { from: range.from } : {}),
      ...(range.to ? { to: range.to } : {}),
    }),
    [page, pageSize, statusFilter, range, orderId],
  );

  const { data, isLoading, isFetching, error, refetch } = useGetAdminRefundsQuery(queryParams, {
    pollingInterval: 5000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });

  const proofMissing = !proofFile;

  // Đọc thiết lập hệ thống về mã giao dịch
  const { data: paymentSettings } = useGetBusinessSettingsQuery("payment");
  const transferRefRequired = useMemo(() => {
    const setting = paymentSettings?.data?.find((s) => s.key === REQUIRE_TRANSFER_REF_KEY);
    return (setting?.value ?? setting?.defaultValue) === "true";
  }, [paymentSettings]);
  const transferRefMissing = transferRefRequired && !bankTransferRef.trim();

  const handleRangeChange = useCallback((next: { from: string; to: string }) => {
    setRange(next);
    setPage(0);
  }, []);

  const handleStatusChange = (status: string) => {
    if (onStatusFilterChange) {
      onStatusFilterChange(status);
    } else {
      setInternalStatus(status);
    }
    setPage(0);
  };

  const handleOpenAction = (refund: AdminRefund, type: "APPROVE" | "REJECT" | "DETAIL") => {
    setSelectedRefund(refund);
    setActionType(type);
    setBankTransferRef("");
    setRejectionReason("");
    setProofFile(null);
    setProofPreviewUrl(null);
  };

  const handleCloseModal = () => {
    setSelectedRefund(null);
    setActionType(null);
    setBankTransferRef("");
    setRejectionReason("");
    if (proofPreviewUrl && proofPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofFile(null);
    setProofPreviewUrl(null);
  };

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(t("admin.refunds.page.table.copied", { text }));
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  // Xử lý chọn ảnh minh chứng chuyển khoản
  const handleProofFileChange = (file: File | undefined) => {
    if (!file) return;
    if (proofPreviewUrl && proofPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveProofFile = () => {
    if (proofPreviewUrl && proofPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofFile(null);
    setProofPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleApprove = async () => {
    if (!selectedRefund) return;
    if (proofMissing) {
      toast.error(t("admin.refunds.page.table.proofRequiredToast"));
      return;
    }
    if (transferRefMissing) {
      toast.error(t("admin.payments.refund.toast.transferRefRequired"));
      return;
    }

    setIsSubmittingApproval(true);
    let finalProofImageUrl: string | undefined = undefined;

    try {
      // 1. Tải ảnh lên Cloudinary nếu có chọn ảnh
      if (proofFile) {
        try {
          const uploaded = await upload([proofFile]);
          finalProofImageUrl = uploaded[0]?.secureUrl;
        } catch (uploadErr) {
          // Fallback nếu Cloudinary bị tắt ở môi trường local
          console.warn("Cloudinary upload fallback to data URL:", uploadErr);
          finalProofImageUrl = await fileToDataUrl(proofFile);
        }
      }

      // 2. Chuẩn bị bankTransferRef: ghim link ảnh vào nếu <= 100 ký tự để DB máy chủ live luôn lưu được 100%
      let submitTransferRef = bankTransferRef.trim();
      if (finalProofImageUrl) {
        const combined = submitTransferRef
          ? `${submitTransferRef} | ${finalProofImageUrl}`
          : finalProofImageUrl;
        if (combined.length <= 100) {
          submitTransferRef = combined;
        } else if (finalProofImageUrl.length <= 100) {
          submitTransferRef = finalProofImageUrl;
        }
      }

      // 3. Gửi API duyệt hoàn tiền
      await approveRefund({
        refundId: selectedRefund.id,
        bankTransferRef: submitTransferRef || undefined,
        proofImageUrl: finalProofImageUrl,
      }).unwrap();

      toast.success(t("admin.payments.refund.toast.approved", { id: selectedRefund.id }));
      handleCloseModal();
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || t("admin.payments.refund.toast.approveFailed"));
    } finally {
      setIsSubmittingApproval(false);
    }
  };

  const handleReject = async () => {
    if (!selectedRefund) return;
    if (!rejectionReason.trim()) {
      toast.error(t("admin.payments.refund.toast.reasonRequired"));
      return;
    }
    try {
      await rejectRefund({
        refundId: selectedRefund.id,
        rejectionReason: rejectionReason.trim(),
      }).unwrap();
      toast.success(t("admin.payments.refund.toast.rejected", { id: selectedRefund.id }));
      handleCloseModal();
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || t("admin.payments.refund.toast.rejectFailed"));
    }
  };

  const pageData = data?.data;
  const refunds = pageData?.content ?? [];

  // Tạo URL VietQR chuẩn
  const getVietQrUrl = (refund: AdminRefund) => {
    if (!refund.bankCode || !refund.accountNumber) return null;
    const addInfo = encodeURIComponent(transferContentOf(refund));
    const accountName = refund.accountHolderName
      ? `&accountName=${encodeURIComponent(refund.accountHolderName)}`
      : "";
    return `https://img.vietqr.io/image/${refund.bankCode}-${refund.accountNumber}-compact2.png?amount=${refund.amount}&addInfo=${addInfo}${accountName}`;
  };

  const columns = [
    columnHelper.accessor("id", {
      header: t("admin.payments.refund.table.ticket"),
      cell: ({ row }) => (
        <div className="max-w-[112px]" data-tour={row.index === 0 ? "refunds-first-row" : undefined}>
          <button
            type="button"
            onClick={() => handleOpenAction(row.original, "DETAIL")}
            className="font-mono font-bold text-xs text-primary hover:underline cursor-pointer text-left"
            title={t("admin.refunds.page.table.viewTicketDetail")}
          >
            {/* Chấm đỏ: yêu cầu đang chờ hoàn — cùng điều kiện chấm trên sidebar */}
            {row.original.status === "PENDING" && (
              <AlertDot inline label={t("admin.refunds.rowAlert")} className="mr-1 -mt-0.5" />
            )}
            #{row.original.id}
          </button>
          <div>
            <RefundPaymentButton
              paymentId={row.original.paymentId}
              referenceId={row.original.paymentReferenceId}
              onOpenPayment={setDetailPaymentId}
              className="max-w-[110px] text-[10px]"
            />
          </div>
        </div>
      ),
    }),
    columnHelper.accessor("customer", {
      header: t("common.customer"),
      cell: ({ row }) => (
        <RefundUserLink
          userId={row.original.userId}
          fullName={row.original.customer?.fullName}

          deleted={row.original.customer?.deleted}
          phoneNumber={row.original.customer?.phoneNumber}
          email={row.original.customer?.email}
          dense
          className="max-w-[120px]"
        />
      ),
    }),
    columnHelper.accessor("orderId", {
      header: t("common.order"),
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div className="space-y-0.5">
            <div>
              <RefundOrderLink
                orderId={item.orderId}
                order={item.order}
                className="text-[10.5px] tracking-tight whitespace-nowrap"
              />
            </div>
            <RefundIncidentLink
              reason={item.reason}
              orderCode={item.order?.orderCode}
            />
          </div>
        );
      },
    }),
    columnHelper.accessor("amount", {
      header: t("admin.payments.refund.table.amount"),
      cell: ({ row }) => {
        const rateInfo = getRefundRateInfo(row.original);
        const pctLabel = formatRefundPercent(rateInfo.percent);
        const baseDisplay = rateInfo.baseAmount ?? row.original.paymentAmount;
        return (
          <div className="text-right space-y-0.5 whitespace-nowrap">
            <div className="flex items-center justify-end gap-1">
              <p className="font-semibold text-xs text-emerald-600 dark:text-emerald-400 font-mono">
                {formatCurrency(row.original.amount)}
              </p>
              {!rateInfo.isCompensation && pctLabel && (
                <span className="inline-block text-[9px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 px-1 py-0 rounded">
                  {pctLabel}
                </span>
              )}
            </div>
            {rateInfo.isCompensation ? (
              <span className="inline-block text-[9.5px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1 py-0.5 rounded">
                {pctLabel
                  ? t("admin.refunds.page.table.compensationBadgePct", { pct: pctLabel })
                  : t("admin.refunds.page.table.compensationBadge")}
              </span>
            ) : (
              <p className="text-[10px] text-muted-foreground font-mono">
                {t("admin.payments.refund.table.original", {
                  amount: formatCurrency(baseDisplay),
                })}
              </p>
            )}
          </div>
        );
      },
    }),
    columnHelper.accessor("accountNumber", {
      header: t("admin.payments.refund.table.account"),
      cell: ({ row }) => {
        const { bankName, bankCode, accountNumber, accountHolderName } = row.original;
        if (!accountNumber) {
          const isCompensation = (row.original.reason || "").includes("[Bồi thường sự cố");
          return (
            <div className="space-y-0.5 max-w-[135px]">
              <span className="text-[11px] text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded font-medium inline-block">
                {t("admin.payments.refund.table.noAccount")}
              </span>
              {isCompensation && (
                <p className="text-[10px] text-amber-700 leading-tight">
                  {t("admin.refunds.page.table.accountUpdateNotified")}
                </p>
              )}
            </div>
          );
        }
        return (
          <div className="space-y-0.5 text-[11px] max-w-[125px]">
            <div className="flex items-center gap-1 font-medium">
              <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="truncate">{bankName || bankCode}</span>
            </div>
            <div className="flex items-center gap-1">
              <CreditCard className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="font-mono font-semibold truncate">{accountNumber}</span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <User className="h-2.5 w-2.5 shrink-0" />
              <span className="uppercase font-medium truncate" title={accountHolderName || undefined}>
                {accountHolderName || EMPTY_VALUE}
              </span>
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor("status", {
      header: t("common.status"),
      cell: ({ row }) => (
        <div className="space-y-0.5 max-w-[120px]">
          <MetaBadge meta={refundStatusMeta(row.original.status)} className="text-[10.5px] px-1.5 py-0" />
          {cleanTransferRef(row.original.bankTransferRef) && (
            <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 whitespace-nowrap">
              <span>{t("admin.refunds.page.table.transferRef")}</span>
              <CopyableCode
                value={cleanTransferRef(row.original.bankTransferRef)}
                className="text-[10px] max-w-[78px] [&_span]:truncate"
              />
            </div>
          )}
          {row.original.rejectionReason && (
            <p className="text-[10px] text-rose-600 max-w-[115px] truncate" title={row.original.rejectionReason}>
              {t("admin.payments.refund.table.rejectionReason", {
                reason: row.original.rejectionReason,
              })}
            </p>
          )}
        </div>
      ),
    }),
    columnHelper.accessor("requestedAt", {
      header: t("common.time"),
      cell: ({ row }) => {
        const dt = formatDateTime(row.original.requestedAt);
        const [timePart, datePart] = dt.includes(" ") ? dt.split(" ") : [dt, ""];
        return (
          <div className="font-mono text-[10.5px] space-y-0.5 max-w-[96px]">
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
              <div className="flex flex-col leading-tight">
                <span className="font-semibold text-foreground">{timePart}</span>
                <span className="text-[10px] text-muted-foreground">{datePart}</span>
              </div>
            </div>
            {row.original.processedAt && (
              <p
                className="text-[9.5px] text-muted-foreground pl-4 leading-tight whitespace-normal"
                title={t("admin.payments.refund.table.processedAt", { time: formatDateTime(row.original.processedAt) })}
              >
                {t("admin.refunds.page.table.processedShort", { time: formatDateTime(row.original.processedAt) })}
              </p>
            )}
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "actions",
      header: () => (
        <span className="text-right block">{t("admin.payments.actionsHeader")}</span>
      ),
      cell: ({ row }) => {
        const item = row.original;
        const first = row.index === 0;
        // Nút xếp dọc, cùng bề rộng, cỡ nhỏ: cột hẹp lại để cả bảng vừa màn hình, không phải kéo ngang.
        const btn = "h-6 w-full justify-start gap-1 px-1.5 text-[11px] font-medium";
        return (
          <div className="ml-auto flex w-max flex-col gap-1" data-tour={first ? "refunds-first-actions" : undefined}>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn(btn, "text-muted-foreground hover:text-foreground")}
              onClick={() => handleOpenAction(item, "DETAIL")}
              data-tour={first ? "refunds-first-detail" : undefined}
            >
              <Eye className="h-3 w-3 shrink-0" />
              {t("button.detail")}
            </Button>
            {item.status === "PENDING" && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className={cn(
                    btn,
                    "border-emerald-300 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950",
                  )}
                  onClick={() => handleOpenAction(item, "APPROVE")}
                  data-tour={first ? "refunds-first-approve" : undefined}
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  {t("admin.payments.refund.table.approve")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className={cn(
                    btn,
                    "border-rose-300 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950",
                  )}
                  onClick={() => handleOpenAction(item, "REJECT")}
                  data-tour={first ? "refunds-first-reject" : undefined}
                >
                  <XCircle className="h-3 w-3 shrink-0" />
                  {t("dropdown.reject")}
                </Button>
              </>
            )}
          </div>
        );
      },
    }),
  ];

  const qrUrl = selectedRefund ? getVietQrUrl(selectedRefund) : null;
  const transferContent = selectedRefund ? transferContentOf(selectedRefund) : "";
  const selectedIncidentCode = selectedRefund ? compensationIncidentCode(selectedRefund.reason) : null;
  const selectedRateInfo = getRefundRateInfo(selectedRefund);
  const selectedPctLabel = formatRefundPercent(selectedRateInfo.percent);

  return (
    <div className="space-y-4">
      {/* Thanh lọc trạng thái và thời gian */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-muted/60 p-1 rounded-lg" data-tour="refunds-status-filter">
          {STATUS_TABS.map((tab) => {
            const isTabActive = statusFilter === tab.key;
            const showBadge = tab.key === "PENDING" && typeof pendingCount === "number" && pendingCount > 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleStatusChange(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  isTabActive
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{t(tab.labelKey)}</span>
                {showBadge && (
                  <span
                    className={`inline-flex items-center justify-center px-1.5 py-0.2 text-[10px] font-bold rounded-full ${
                      isTabActive
                        ? "bg-amber-500 text-white"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div data-tour="refunds-date-range">
          <DateRangeFilter value={range} onChange={handleRangeChange} allowEmpty />
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {t("admin.payments.refund.dateHint")}{" "}
        {isFetching
          ? t("common.loadingEllipsis")
          : t("admin.payments.refund.count", {
              total: formatNumber(pageData?.totalElements ?? 0),
            })}
      </p>

      {error && <ReportErrorState error={error} onRetry={refetch} />}

      <DataTable
        columns={columns}
        data={refunds}
        isLoading={isLoading}
        compact
        emptyMessage={t("admin.payments.refund.empty")}
        serverPagination={{
          pageIndex: page,
          pageSize,
          pageCount: pageData?.totalPages ?? 0,
          totalRows: pageData?.totalElements ?? 0,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(0);
          },
        }}
      />

      {/* ========================================================================= */}
      {/* MODAL DUYỆT & CHUYỂN KHOẢN HOÀN TIỀN (3 cột gọn vừa 1 màn hình, nút cố định) */}
      {/* ========================================================================= */}
      <Dialog
        open={actionType === "APPROVE" && !!selectedRefund}
        onOpenChange={handleCloseModal}
      >
        <DialogContent className="flex flex-col gap-0 p-0 sm:max-w-6xl w-[95vw] max-h-[92vh] overflow-hidden">
          <DialogHeader className="shrink-0 px-5 py-3.5 pr-12 border-b bg-card">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="flex items-center gap-2 text-emerald-600 text-base sm:text-lg">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                {t("admin.payments.refund.approve.title")}
              </DialogTitle>
              {selectedRefund && (
                <Badge variant="outline" className="text-[11px] font-mono">
                  {t("admin.refunds.page.approve.ticketBadge", { id: selectedRefund.id })}
                </Badge>
              )}
            </div>
            <DialogDescription className="text-xs">
              {t("admin.payments.refund.approve.description")}
            </DialogDescription>
          </DialogHeader>

          {selectedRefund && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
                {/* CỘT 1 (4/12): Tài khoản nhận & Thông tin đơn đối soát */}
                <div className="lg:col-span-4 flex flex-col gap-3">
                  {/* 1. Thông tin STK của customer */}
                  <div
                    className="bg-card border border-border/80 rounded-xl p-3 space-y-2 shadow-2xs"
                    data-tour="refund-approve-account"
                  >
                    <span className="text-[11px] font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-primary" />
                      {t("admin.refunds.page.approve.accountInfoTitle")}
                    </span>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-muted/40 p-2.5 rounded-lg border border-border/40">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] text-muted-foreground">{t("admin.payments.bank.bank")}:</span>
                        <p className="font-semibold text-foreground truncate">
                          {selectedRefund.bankName || selectedRefund.bankCode || t("admin.refunds.page.approve.notUpdated")}
                        </p>
                      </div>

                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] text-muted-foreground">{t("admin.payments.bank.accountNumber")}:</span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono font-bold text-foreground truncate">
                            {selectedRefund.accountNumber || t("admin.payments.bank.none")}
                          </span>
                          {selectedRefund.accountNumber && (
                            <button
                              type="button"
                              onClick={() => handleCopy(selectedRefund.accountNumber!, "acc")}
                              className="text-muted-foreground hover:text-foreground shrink-0"
                              title={t("admin.refunds.page.approve.copyAccountNumber")}
                            >
                              {copiedKey === "acc" ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-0.5 col-span-2 pt-1.5 border-t border-border/40">
                        <span className="text-[11px] text-muted-foreground">{t("admin.refunds.page.approve.accountHolderName")}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold uppercase tracking-wider text-foreground truncate">
                            {selectedRefund.accountHolderName || t("admin.refunds.page.approve.notUpdated")}
                          </span>
                          {selectedRefund.accountHolderName && (
                            <button
                              type="button"
                              onClick={() => handleCopy(selectedRefund.accountHolderName!, "holder")}
                              className="text-muted-foreground hover:text-foreground shrink-0"
                              title={t("admin.refunds.page.approve.copyAccountHolder")}
                            >
                              {copiedKey === "holder" ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Thông tin đơn, số tiền & lý do */}
                  <div
                    className="bg-card border border-border/80 rounded-xl p-3 space-y-2 shadow-2xs flex-1 flex flex-col"
                    data-tour="refund-approve-order"
                  >
                    <span className="text-[11px] font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      {t("admin.refunds.page.approve.orderInfoTitle")}
                    </span>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] text-muted-foreground block">{t("admin.refunds.page.approve.orderToRefund")}</span>
                        <RefundOrderLink
                          orderId={selectedRefund.orderId}
                          order={selectedRefund.order}
                          onNavigate={handleCloseModal}
                        />
                      </div>

                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] text-muted-foreground block">{t("admin.users.activity.paymentCode")}:</span>
                        <RefundPaymentButton
                          paymentId={selectedRefund.paymentId}
                          referenceId={selectedRefund.paymentReferenceId}
                          onOpenPayment={setDetailPaymentId}
                          className="text-xs"
                        />
                      </div>

                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] text-muted-foreground block">{t("common.customer")}:</span>
                        <RefundUserLink
                          userId={selectedRefund.userId}
                          fullName={selectedRefund.customer?.fullName}

                          deleted={selectedRefund.customer?.deleted}
                          phoneNumber={selectedRefund.customer?.phoneNumber}
                          compact
                          onNavigate={handleCloseModal}
                        />
                      </div>

                      {selectedIncidentCode && (
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[11px] text-muted-foreground block">{t("admin.refunds.page.links.incidentCode")}:</span>
                          <RefundIncidentLink
                            reason={selectedRefund.reason}
                            orderCode={selectedRefund.order?.orderCode}
                            onNavigate={handleCloseModal}
                          />
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <span className="text-[11px] text-muted-foreground block">
                          {selectedRateInfo.baseKind
                            ? t(`admin.refunds.page.baseKind.${selectedRateInfo.baseKind}`)
                            : t("admin.refunds.page.approve.originalPaidAmount")}
                        </span>
                        <span className="font-mono text-foreground font-medium">
                          {formatCurrency(selectedRateInfo.baseAmount ?? selectedRefund.paymentAmount)}
                        </span>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[11px] text-muted-foreground block">{t("admin.refunds.page.approve.requestedAmount")}</span>
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(selectedRefund.amount)}
                          </span>
                          {selectedPctLabel && (
                            <Badge
                              variant="outline"
                              className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-semibold py-0 px-1.5"
                            >
                              {selectedPctLabel}
                            </Badge>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopy(selectedRefund.amount.toString(), "amount")}
                            className="text-muted-foreground hover:text-foreground shrink-0"
                            title={t("admin.refunds.page.approve.copyAmount")}
                          >
                            {copiedKey === "amount" ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {selectedPctLabel && (
                        <div className="col-span-2 flex items-center justify-between gap-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/50 px-2.5 py-1.5">
                          <span className="text-[11px] text-emerald-800 dark:text-emerald-200 font-medium">
                            {t("admin.refunds.page.refundPercentRowLabel")}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 text-right">
                            {selectedRateInfo.baseAmount != null
                              ? t("admin.refunds.page.refundPercentValue", {
                                  pct: selectedPctLabel,
                                  amount: formatCurrency(selectedRefund.amount),
                                  base: formatCurrency(selectedRateInfo.baseAmount),
                                })
                              : t("admin.refunds.page.refundPercentBadge", { pct: selectedPctLabel })}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="pt-1 border-t border-border/40 space-y-1 text-xs">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {t("admin.refunds.page.refundReasonLabel")}
                      </span>
                      <p className="p-2 rounded-lg bg-muted/40 border border-border/40 text-foreground/90 italic leading-snug whitespace-pre-wrap max-h-28 overflow-y-auto">
                        {cleanReason(selectedRefund.reason) ? `"${cleanReason(selectedRefund.reason)}"` : t("admin.refunds.page.noReasonNote")}
                      </p>
                    </div>

                    {getCustomerAttachment(selectedRefund) && (
                      <div className="pt-1 border-t border-border/40 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={getCustomerAttachment(selectedRefund)!}
                            alt={t("admin.refunds.page.approve.customerAttachmentAlt")}
                            className="w-11 h-11 object-cover rounded-md border border-border/60 bg-muted/30 cursor-pointer shrink-0"
                            onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                          />
                          <span className="font-medium text-blue-600 flex items-center gap-1 text-[11px] truncate">
                            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{t("admin.refunds.page.approve.customerAttachment")}</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                          className="text-primary hover:underline text-[11px] flex items-center gap-1 font-semibold shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t("admin.refunds.page.zoom")}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* CỘT 2 (4/12): Nhập mã GD, tải ảnh UNC & cảnh báo */}
                <div className="lg:col-span-4 flex flex-col justify-between gap-3 bg-card border border-border/80 rounded-xl p-3 shadow-2xs">
                  <div className="space-y-3">
                    {/* 3. Nhập Mã tham chiếu giao dịch ngân hàng / UNC */}
                    <div className="space-y-1.5" data-tour="refund-approve-ref">
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>
                          {t("admin.payments.refund.approve.transferRefLabel")}
                          {transferRefRequired ? (
                            <span className="text-rose-500 ml-0.5">*</span>
                          ) : (
                            <span className="text-muted-foreground font-normal ml-1">{t("admin.payments.optional")}</span>
                          )}
                        </span>
                      </label>
                      <Input
                        placeholder={t("admin.refunds.page.approve.transferRefPlaceholder")}
                        value={bankTransferRef}
                        onChange={(e) => setBankTransferRef(e.target.value)}
                        className="text-xs font-mono h-9"
                      />
                      {transferRefRequired && (
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          {t("admin.payments.refund.approve.transferRefRequiredHint")}
                        </p>
                      )}
                    </div>

                    {/* 4. Tải ảnh minh chứng chuyển khoản */}
                    <div className="space-y-1.5" data-tour="refund-approve-proof">
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5 text-primary" />
                          {t("admin.refunds.page.approve.proofLabel")}
                          <span className="text-rose-500 font-bold">*</span>:
                        </span>
                        <span className="text-[11px] font-medium text-rose-500">{t("admin.refunds.page.approve.proofRequired")}</span>
                      </label>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleProofFileChange(e.target.files?.[0])}
                      />

                      {proofPreviewUrl ? (
                        <div className="relative rounded-xl overflow-hidden border border-border bg-muted/30 p-2 flex items-center gap-2.5">
                          <img
                            src={proofPreviewUrl}
                            alt={t("admin.refunds.page.approve.proofAlt")}
                            className="w-16 h-16 object-cover rounded-lg border bg-white shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                            onClick={() => setViewingProofUrl(proofPreviewUrl)}
                            title={t("admin.refunds.page.approve.clickToEnlarge")}
                          />
                          <div className="min-w-0 flex-1 space-y-1 text-xs">
                            <p className="font-medium text-foreground truncate">
                              {proofFile?.name || t("admin.refunds.page.transferProof")}
                            </p>
                            <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t("admin.refunds.page.approve.proofSelected")}</span>
                            </p>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs px-2"
                                onClick={() => fileInputRef.current?.click()}
                              >
                                {t("admin.refunds.page.approve.changeImage")}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                onClick={handleRemoveProofFile}
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                {t("button.delete")}
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className="border-2 border-dashed border-border/80 hover:border-primary/60 hover:bg-primary/5 rounded-xl p-4 text-center cursor-pointer transition-all space-y-1.5"
                        >
                          <div className="mx-auto w-9 h-9 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                            <Upload className="w-4 h-4 text-primary" />
                          </div>
                          <p className="text-xs font-semibold text-foreground">
                            {t("admin.refunds.page.approve.uploadPrompt")}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {t("admin.refunds.page.approve.uploadFormats")}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cảnh báo hành động */}
                  <div
                    data-tour="refund-approve-warning"
                    className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                    <p className="leading-snug text-[11px]">
                      {selectedIncidentCode ? (
                        <Trans
                          i18nKey="admin.refunds.page.approve.warningCompensation"
                          values={{ code: selectedIncidentCode }}
                          components={{ b: <strong /> }}
                        />
                      ) : (
                        <Trans
                          i18nKey="admin.refunds.page.approve.warningRefund"
                          components={{ b: <strong /> }}
                        />
                      )}
                    </p>
                  </div>
                </div>

                {/* CỘT 3 (4/12): Mã QR Code ngân hàng (VietQR) */}
                <div className="lg:col-span-4 flex flex-col justify-between gap-2.5 bg-muted/20 border border-border/80 rounded-xl p-3">
                  <div className="space-y-2.5" data-tour="refund-approve-qr">
                    <div className="text-center space-y-0.5">
                      <span className="text-[11px] font-semibold text-foreground uppercase tracking-wide flex items-center justify-center gap-1.5">
                        <QrCode className="w-4 h-4 text-emerald-600" />
                        {t("admin.refunds.page.approve.vietQrTitle")}
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {t("admin.refunds.page.approve.vietQrHint")}
                      </p>
                    </div>

                    {qrUrl ? (
                      <div className="flex flex-col items-center justify-center p-2.5 bg-white dark:bg-card border border-border/80 rounded-xl shadow-xs space-y-1.5">
                        <img
                          src={qrUrl}
                          alt={t("common.a11y.vietQr")}
                          className="w-44 h-44 object-contain rounded-lg"
                        />
                        <a
                          href={qrUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-primary hover:underline flex items-center gap-1 font-medium"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t("admin.refunds.page.approve.openQrLarge")}
                        </a>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-xs flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>{t("admin.refunds.page.approve.missingBankInfo")}</span>
                      </div>
                    )}
                  </div>

                  {/* Bảng cú pháp sao chép nhanh */}
                  <div className="bg-card border border-border/80 rounded-lg p-2.5 space-y-1.5 text-xs">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-muted-foreground text-[11px] shrink-0">{t("admin.refunds.page.approve.transferContent")}</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-foreground truncate">
                          {transferContent}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(transferContent, "content")}
                          className="text-muted-foreground hover:text-foreground shrink-0"
                          title={t("admin.refunds.page.approve.copyContent")}
                        >
                          {copiedKey === "content" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between items-center gap-2">
                      <span className="text-muted-foreground text-[11px] shrink-0">{t("admin.refunds.page.approve.transferAmount")}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-emerald-600">
                          {formatCurrency(selectedRefund.amount)}
                        </span>
                        {selectedPctLabel && (
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-semibold py-0 px-1.5"
                          >
                            {selectedPctLabel}
                          </Badge>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(selectedRefund.amount.toString(), "amount2")}
                          className="text-muted-foreground hover:text-foreground shrink-0"
                          title={t("admin.refunds.page.approve.copyAmount")}
                        >
                          {copiedKey === "amount2" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter
            className="shrink-0 px-5 py-3 border-t bg-card flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 sm:space-x-0"
            data-tour="refund-approve-actions"
          >
            <div className="text-[11px] text-rose-500 font-medium">
              {proofMissing ? t("admin.refunds.page.approve.proofMissingHint") : null}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseModal}
                disabled={isSubmittingApproval || isCloudinaryUploading}
              >
                {t("button.cancel")}
              </Button>
              <Button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleApprove}
                disabled={isSubmittingApproval || isCloudinaryUploading || transferRefMissing || proofMissing}
              >
                {(isSubmittingApproval || isCloudinaryUploading) && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {t("admin.payments.refund.approve.confirm")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL TỪ CHỐI HOÀN TIỀN */}
      {/* ========================================================================= */}
      <Dialog
        open={actionType === "REJECT" && !!selectedRefund}
        onOpenChange={handleCloseModal}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <XCircle className="h-5 w-5" />
              {t("admin.payments.refund.reject.title")}
            </DialogTitle>
            <DialogDescription>
              {t("admin.payments.refund.reject.description")}
            </DialogDescription>
          </DialogHeader>

          {selectedRefund && (
            <div className="space-y-3 py-1">
              <div className="bg-muted/60 p-3 rounded-lg space-y-1.5 text-xs border border-border/40" data-tour="refund-reject-info">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.payments.refund.table.ticket")}:</span>
                  <span className="font-mono font-semibold">#{selectedRefund.id}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("common.order")}:</span>
                  <RefundOrderLink
                    orderId={selectedRefund.orderId}
                    order={selectedRefund.order}
                    onNavigate={handleCloseModal}
                  />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.users.activity.paymentCode")}:</span>
                  <RefundPaymentButton
                    paymentId={selectedRefund.paymentId}
                    referenceId={selectedRefund.paymentReferenceId}
                    onOpenPayment={setDetailPaymentId}
                    className="text-xs"
                  />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("common.customer")}:</span>
                  <RefundUserLink
                    userId={selectedRefund.userId}
                    fullName={selectedRefund.customer?.fullName}

                    deleted={selectedRefund.customer?.deleted}
                    phoneNumber={selectedRefund.customer?.phoneNumber}
                    compact
                    onNavigate={handleCloseModal}
                  />
                </div>
                {selectedRateInfo.baseAmount != null && (
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">
                      {t(`admin.refunds.page.baseKind.${selectedRateInfo.baseKind ?? "paidAmount"}`)}
                    </span>
                    <span className="font-mono font-medium">
                      {formatCurrency(selectedRateInfo.baseAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.payments.refund.reject.requestedAmount")}:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-rose-600">
                      {formatCurrency(selectedRefund.amount)}
                    </span>
                    {selectedPctLabel && (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-semibold py-0 px-1.5"
                      >
                        {selectedPctLabel}
                      </Badge>
                    )}
                  </div>
                </div>
                {selectedPctLabel && (
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-muted-foreground">{t("admin.refunds.page.refundPercentRowLabel")}</span>
                    <span className="font-mono font-semibold text-foreground text-right">
                      {selectedRateInfo.baseAmount != null
                        ? t("admin.refunds.page.refundPercentValue", {
                            pct: selectedPctLabel,
                            amount: formatCurrency(selectedRefund.amount),
                            base: formatCurrency(selectedRateInfo.baseAmount),
                          })
                        : t("admin.refunds.page.refundPercentBadge", { pct: selectedPctLabel })}
                    </span>
                  </div>
                )}
              </div>

              {/* Thông tin lý do hoàn tiền */}
              <div className="bg-muted/40 p-3 rounded-lg border border-border/40 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">{t("admin.refunds.page.refundReasonLabel")}</span>
                  {cleanReason(selectedRefund.reason).includes("[Bồi thường sự cố") && (
                    <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-300 text-[10px] py-0 px-1 font-semibold">
                      {t("admin.refunds.page.reject.compensationDropBadge")}
                    </Badge>
                  )}
                </div>
                <p className="text-foreground/90 italic leading-relaxed whitespace-pre-wrap">
                  {cleanReason(selectedRefund.reason) ? `"${cleanReason(selectedRefund.reason)}"` : t("admin.refunds.page.noReasonNote")}
                </p>
              </div>

              {/* Ảnh minh chứng từ khách hàng nếu có */}
              {getCustomerAttachment(selectedRefund) && (
                <div className="space-y-1.5 text-xs p-2.5 rounded-lg bg-card border border-border/60">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium flex items-center gap-1 text-blue-600">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {t("admin.refunds.page.reject.customerProof")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                      className="text-primary hover:underline text-[11px] flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {t("admin.refunds.page.zoom")}
                    </button>
                  </div>
                  <div
                    className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30 cursor-pointer max-h-36 flex items-center justify-center p-1 group"
                    onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                  >
                    <img
                      src={getCustomerAttachment(selectedRefund)!}
                      alt={t("admin.refunds.page.reject.customerAttachmentAlt")}
                      className="w-full h-auto max-h-36 object-contain rounded group-hover:scale-105 transition-transform"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5" data-tour="refund-reject-reason">
                <label className="text-xs font-semibold text-foreground">
                  {t("admin.payments.rejectionReason")} <span className="text-rose-500">*</span>:
                </label>
                <Textarea
                  placeholder={t("admin.payments.refund.reject.placeholder")}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  rows={3}
                  className="text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0" data-tour="refund-reject-actions">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseModal}
              disabled={isRejecting}
            >
              {t("button.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleReject}
              disabled={isRejecting}
            >
              {isRejecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("admin.payments.refund.reject.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RefundDetailDialog
        refund={actionType === "DETAIL" ? selectedRefund : null}
        onClose={handleCloseModal}
        onOpenPayment={setDetailPaymentId}
      />

      <PaymentDetailModal
        paymentId={detailPaymentId}
        onClose={() => setDetailPaymentId(null)}
        onUpdated={refetch}
      />

      {/* ========================================================================= */}
      {/* LIGHTBOX XEM ẢNH MINH CHỨNG PHÓNG TO (khi duyệt / từ chối) */}
      {/* ========================================================================= */}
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
    </div>
  );
}

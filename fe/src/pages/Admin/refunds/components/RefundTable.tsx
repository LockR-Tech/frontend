import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { useNavigate, useSearchParams } from "react-router-dom";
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
  Download,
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

const columnHelper = createColumnHelper<AdminRefund>();

/** Trích xuất URL ảnh minh chứng khách hàng: ưu tiên customerAttachmentUrl, fallback parse từ reason */
export const getCustomerAttachment = (r?: AdminRefund | null): string | null => {
  if (!r) return null;
  if (r.customerAttachmentUrl && r.customerAttachmentUrl.trim().length > 0) {
    return r.customerAttachmentUrl;
  }
  if (r.reason) {
    const match = r.reason.match(/\[Ảnh minh chứng:\s*(https?:\/\/[^\s\]]+|data:image\/[^;]+;base64,[^\s\]]+)\]/i);
    if (match && match[1]) return match[1];
  }
  return null;
};

/** Tách bỏ phần URL ảnh đính kèm trong nội dung lý do để hiển thị văn bản sạch */
export const cleanReason = (reason?: string | null): string => {
  if (!reason) return "";
  return reason.replace(/\s*\[Ảnh minh chứng:\s*(https?:\/\/[^\s\]]+|data:image\/[^;]+;base64,[^\s\]]+)\]/gi, "").trim();
};

/** Trích xuất URL ảnh UNC từ admin: ưu tiên proofImageUrl, fallback parse từ bankTransferRef */
export const getAdminProof = (r?: AdminRefund | null): string | null => {
  if (!r) return null;
  if (r.proofImageUrl && r.proofImageUrl.trim().length > 0) return r.proofImageUrl;
  if (r.bankTransferRef) {
    const match = r.bankTransferRef.match(/https?:\/\/[^\s|]+/i);
    if (match) return match[0];
  }
  return null;
};

/** Tách bỏ URL ảnh trong mã giao dịch để hiển thị mã GD thuần */
export const cleanTransferRef = (ref?: string | null): string => {
  if (!ref) return "";
  return ref.replace(/\s*\|\s*https?:\/\/[^\s|]+/gi, "").replace(/https?:\/\/[^\s|]+/gi, "").trim();
};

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

/// Phiếu chi bồi thường sự cố rơi kiện: payment-service ghi lý do "[Bồi thường sự cố DPI-…] …".
function compensationIncidentCode(reason?: string | null): string | null {
  const match = (reason || "").match(/\[Bồi thường sự cố ([^\]]+)\]/);
  return match ? match[1].trim() : null;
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
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [internalStatus, setInternalStatus] = useState<string>("ALL");
  const [range, setRange] = useState({ from: "", to: "" });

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
        <div data-tour={row.index === 0 ? "refunds-first-row" : undefined}>
          <button
            type="button"
            onClick={() => handleOpenAction(row.original, "DETAIL")}
            className="font-mono font-bold text-sm text-primary hover:underline cursor-pointer text-left"
            title={t("admin.refunds.page.table.viewTicketDetail")}
          >
            {/* Chấm đỏ: yêu cầu đang chờ hoàn — cùng điều kiện chấm trên sidebar */}
            {row.original.status === "PENDING" && (
              <AlertDot inline label={t("admin.refunds.rowAlert")} className="mr-1.5 -mt-0.5" />
            )}
            #{row.original.id}
          </button>
          <p className="text-[11px] text-muted-foreground font-mono">
            {t("admin.payments.refund.table.paymentRef", { id: row.original.paymentId })}
          </p>
        </div>
      ),
    }),
    columnHelper.accessor("customer", {
      header: t("common.customer"),
      cell: ({ row }) => {
        const { customer } = row.original;
        return (
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">
              {customer?.fullName || t("admin.orders.lookup.name")}
            </p>
            <p className="text-[11px] text-muted-foreground font-mono">
              {customer?.phoneNumber || EMPTY_VALUE}
            </p>
          </div>
        );
      },
    }),
    columnHelper.accessor("orderId", {
      header: t("common.order"),
      cell: ({ row }) => {
        const { order, orderId } = row.original;
        if (!orderId) return <span className="text-xs">{EMPTY_VALUE}</span>;
        return (
          <button
            type="button"
            onClick={() => navigate(`/admin/orders/${orderId}`)}
            className="font-mono text-xs text-primary hover:underline flex items-center gap-1 font-semibold"
            title={t("admin.refunds.page.table.viewOrderDetail")}
          >
            {order?.orderCode ?? t("admin.orders.orderNumber", { id: orderId })}
            <ExternalLink className="h-3 w-3 inline opacity-60" />
          </button>
        );
      },
    }),
    columnHelper.accessor("amount", {
      header: t("admin.payments.refund.table.amount"),
      cell: ({ row }) => {
        const reason = row.original.reason || "";
        const isCompensation = reason.includes("[Bồi thường sự cố");
        const pctMatch = reason.match(/Hoàn\s+(\d+(?:\.\d+)?%)/i);
        return (
          <div className="text-right space-y-0.5">
            <p className="font-semibold text-sm text-emerald-600 dark:text-emerald-400 font-mono">
              {formatCurrency(row.original.amount)}
            </p>
            {isCompensation ? (
              <span className="inline-block text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                {pctMatch
                  ? t("admin.refunds.page.table.compensationBadgePct", { pct: pctMatch[1] })
                  : t("admin.refunds.page.table.compensationBadge")}
              </span>
            ) : (
              <p className="text-[11px] text-muted-foreground font-mono">
                {t("admin.payments.refund.table.original", {
                  amount: formatCurrency(row.original.paymentAmount),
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
            <div className="space-y-1">
              <span className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded font-medium inline-block">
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
          <div className="space-y-0.5 text-xs min-w-[160px]">
            <div className="flex items-center gap-1.5 font-medium">
              <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="truncate max-w-[150px]">{bankName || bankCode}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CreditCard className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="font-mono font-semibold">{accountNumber}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <User className="h-3 w-3 shrink-0" />
              <span className="uppercase font-medium truncate max-w-[150px]">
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
        <div className="space-y-1">
          <MetaBadge meta={refundStatusMeta(row.original.status)} />
          {cleanTransferRef(row.original.bankTransferRef) && (
            <p className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
              <span>{t("admin.refunds.page.table.transferRef")}</span>
              <span className="font-semibold">{cleanTransferRef(row.original.bankTransferRef)}</span>
            </p>
          )}
          {row.original.rejectionReason && (
            <p className="text-[11px] text-rose-600 max-w-[140px] truncate" title={row.original.rejectionReason}>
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
          <div className="font-mono text-xs whitespace-nowrap space-y-0.5">
            <div className="flex items-center gap-1.5">
              <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
              <div className="flex flex-col leading-tight">
                <span className="font-semibold text-foreground">{timePart}</span>
                <span className="text-[11px] text-muted-foreground">{datePart}</span>
              </div>
            </div>
            {row.original.processedAt && (
              <p className="text-[10px] text-muted-foreground pl-4.5 leading-tight" title={t("admin.payments.refund.table.processedAt", { time: formatDateTime(row.original.processedAt) })}>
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
        const btn = "h-6 w-full justify-start gap-1 px-2 text-[11px] font-medium";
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
      {/* MODAL DUYỆT & CHUYỂN KHOẢN HOÀN TIỀN (Chia 2 phần: Trái & Phải) */}
      {/* ========================================================================= */}
      <Dialog
        open={actionType === "APPROVE" && !!selectedRefund}
        onOpenChange={handleCloseModal}
      >
        <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto p-6">
          <DialogHeader className="pb-3 border-b">
            <DialogTitle className="flex items-center gap-2 text-emerald-600 text-lg">
              <CheckCircle2 className="h-5 w-5" />
              {t("admin.payments.refund.approve.title")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t("admin.payments.refund.approve.description")}
            </DialogDescription>
          </DialogHeader>

          {selectedRefund && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-2">
              {/* PHẦN BÊN TRÁI (7 CỘT): Thông tin STK, Chi tiết đơn hàng, Lý do & Tải ảnh minh chứng */}
              <div className="lg:col-span-7 space-y-4">
                {/* 1. Thông tin STK của customer */}
                <div className="bg-card border border-border/80 rounded-xl p-3.5 space-y-2.5 shadow-2xs" data-tour="refund-approve-account">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-primary" />
                      {t("admin.refunds.page.approve.accountInfoTitle")}
                    </span>
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {t("admin.refunds.page.approve.ticketBadge", { id: selectedRefund.id })}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-muted/40 p-3 rounded-lg border border-border/40">
                    <div className="space-y-0.5">
                      <span className="text-[11px] text-muted-foreground">{t("admin.payments.bank.bank")}:</span>
                      <p className="font-semibold text-foreground">
                        {selectedRefund.bankName || selectedRefund.bankCode || t("admin.refunds.page.approve.notUpdated")}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[11px] text-muted-foreground">{t("admin.payments.bank.accountNumber")}:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-foreground">
                          {selectedRefund.accountNumber || t("admin.payments.bank.none")}
                        </span>
                        {selectedRefund.accountNumber && (
                          <button
                            type="button"
                            onClick={() => handleCopy(selectedRefund.accountNumber!, "acc")}
                            className="text-muted-foreground hover:text-foreground"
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

                    <div className="space-y-0.5 sm:col-span-2 pt-1 border-t border-border/40">
                      <span className="text-[11px] text-muted-foreground">{t("admin.refunds.page.approve.accountHolderName")}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold uppercase tracking-wider text-foreground">
                          {selectedRefund.accountHolderName || t("admin.refunds.page.approve.notUpdated")}
                        </span>
                        {selectedRefund.accountHolderName && (
                          <button
                            type="button"
                            onClick={() => handleCopy(selectedRefund.accountHolderName!, "holder")}
                            className="text-muted-foreground hover:text-foreground"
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

                {/* 2. Nội dung customer yêu cầu hoàn tiền cho đơn nào & lý do */}
                <div className="bg-card border border-border/80 rounded-xl p-3.5 space-y-2.5 shadow-2xs" data-tour="refund-approve-order">
                  <span className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-primary" />
                    {t("admin.refunds.page.approve.orderInfoTitle")}
                  </span>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center py-1 border-b border-border/40">
                      <span className="text-muted-foreground">{t("admin.refunds.page.approve.orderToRefund")}</span>
                      {selectedRefund.orderId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/orders/${selectedRefund.orderId}`)}
                          className="font-mono text-primary font-semibold hover:underline flex items-center gap-1"
                        >
                          {selectedRefund.order?.orderCode ?? `#${selectedRefund.orderId}`}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="font-mono">{EMPTY_VALUE}</span>
                      )}
                    </div>

                    <div className="flex justify-between items-center py-1 border-b border-border/40">
                      <span className="text-muted-foreground">{t("admin.refunds.page.approve.originalPaidAmount")}</span>
                      <span className="font-mono text-foreground">
                        {formatCurrency(selectedRefund.paymentAmount)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-1 border-b border-border/40">
                      <span className="text-muted-foreground font-medium">{t("admin.refunds.page.approve.requestedAmount")}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-base text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(selectedRefund.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(selectedRefund.amount.toString(), "amount")}
                          className="text-muted-foreground hover:text-foreground"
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

                    <div className="pt-1 space-y-1">
                      <span className="text-muted-foreground">{t("admin.refunds.page.customerReason")}</span>
                      <p className="p-2.5 rounded-lg bg-muted/40 border border-border/40 text-foreground/90 italic leading-relaxed">
                        {cleanReason(selectedRefund.reason) ? `"${cleanReason(selectedRefund.reason)}"` : t("admin.refunds.page.noReasonNote")}
                      </p>
                    </div>

                    {getCustomerAttachment(selectedRefund) && (
                      <div className="pt-1 space-y-1.5">
                        <span className="text-muted-foreground flex items-center justify-between">
                          <span className="font-medium text-foreground flex items-center gap-1 text-blue-600">
                            <ImageIcon className="w-3.5 h-3.5" />
                            {t("admin.refunds.page.approve.customerAttachment")}
                          </span>
                          <button
                            type="button"
                            onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                            className="text-primary hover:underline text-[11px] flex items-center gap-1 font-semibold"
                          >
                            <ExternalLink className="w-3 h-3" />
                            {t("admin.refunds.page.zoom")}
                          </button>
                        </span>
                        <div
                          className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30 cursor-pointer group max-h-44 flex items-center justify-center p-1"
                          onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                        >
                          <img
                            src={getCustomerAttachment(selectedRefund)!}
                            alt={t("admin.refunds.page.approve.customerAttachmentAlt")}
                            className="w-full h-auto max-h-44 object-contain rounded group-hover:scale-105 transition-transform"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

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
                    <p className="text-[11px] text-muted-foreground">
                      {t("admin.payments.refund.approve.transferRefRequiredHint")}
                    </p>
                  )}
                </div>

                {/* 4. Tải ảnh minh chứng chuyển khoản */}
                <div className="space-y-2" data-tour="refund-approve-proof">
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
                    <div className="relative rounded-xl overflow-hidden border border-border bg-muted/30 p-2 flex items-center gap-3">
                      <img
                        src={proofPreviewUrl}
                        alt={t("admin.refunds.page.approve.proofAlt")}
                        className="w-20 h-20 object-cover rounded-lg border bg-white shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                        onClick={() => setViewingProofUrl(proofPreviewUrl)}
                        title={t("admin.refunds.page.approve.clickToEnlarge")}
                      />
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <p className="font-medium text-foreground truncate">
                          {proofFile?.name || t("admin.refunds.page.transferProof")}
                        </p>
                        <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t("admin.refunds.page.approve.proofSelected")}
                        </p>
                        <div className="flex items-center gap-2 pt-1">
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
                      <div className="mx-auto w-10 h-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                        <Upload className="w-5 h-5 text-primary" />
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

              {/* PHẦN BÊN PHẢI (5 CỘT): Mã QR Code ngân hàng (VietQR) quét chuyển khoản */}
              <div className="lg:col-span-5 flex flex-col justify-between space-y-4 bg-muted/20 border border-border/80 rounded-xl p-4">
                <div className="space-y-3" data-tour="refund-approve-qr">
                  <div className="text-center space-y-1">
                    <span className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center justify-center gap-1.5">
                      <QrCode className="w-4 h-4 text-emerald-600" />
                      {t("admin.refunds.page.approve.vietQrTitle")}
                    </span>
                    <p className="text-[11px] text-muted-foreground">
                      {t("admin.refunds.page.approve.vietQrHint")}
                    </p>
                  </div>

                  {qrUrl ? (
                    <div className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-card border border-border/80 rounded-xl shadow-xs space-y-2">
                      <img
                        src={qrUrl}
                        alt={t("common.a11y.vietQr")}
                        className="w-52 h-auto object-contain rounded-lg"
                      />
                      <div className="flex items-center gap-2 pt-1">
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
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-xs flex items-center gap-2.5">
                      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
                      <span>{t("admin.refunds.page.approve.missingBankInfo")}</span>
                    </div>
                  )}

                  {/* Bảng cú pháp sao chép nhanh */}
                  <div className="bg-card border border-border/80 rounded-lg p-3 space-y-2 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground text-[11px]">{t("admin.refunds.page.approve.transferContent")}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-foreground">
                          {transferContent}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(transferContent, "content")}
                          className="text-muted-foreground hover:text-foreground"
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

                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground text-[11px]">{t("admin.refunds.page.approve.transferAmount")}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-emerald-600">
                          {formatCurrency(selectedRefund.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(selectedRefund.amount.toString(), "amount2")}
                          className="text-muted-foreground hover:text-foreground"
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

                {/* Cảnh báo hành động */}
                <div data-tour="refund-approve-warning" className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <p className="leading-relaxed text-[11px]">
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
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t" data-tour="refund-approve-actions">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseModal}
              disabled={isSubmittingApproval || isCloudinaryUploading}
            >
              {t("button.cancel")}
            </Button>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              {proofMissing && (
                <span className="text-[11px] text-rose-500 font-medium">
                  {t("admin.refunds.page.approve.proofMissingHint")}
                </span>
              )}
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
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.payments.refund.table.ticket")}:</span>
                  <span className="font-mono font-semibold">#{selectedRefund.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.payments.refund.reject.requestedAmount")}:</span>
                  <span className="font-mono font-bold text-rose-600">
                    {formatCurrency(selectedRefund.amount)}
                  </span>
                </div>
              </div>

              {/* Thông tin lý do yêu cầu từ khách hàng */}
              <div className="bg-muted/40 p-3 rounded-lg border border-border/40 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">{t("admin.refunds.page.customerReason")}</span>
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

      {/* ========================================================================= */}
      {/* MODAL XEM CHI TIẾT HOÀN TIỀN (Kèm ảnh minh chứng nếu có) */}
      {/* ========================================================================= */}
      <Dialog
        open={actionType === "DETAIL" && !!selectedRefund}
        onOpenChange={handleCloseModal}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t("admin.payments.refund.detail.title", { id: selectedRefund?.id ?? "" })}
            </DialogTitle>
          </DialogHeader>

          {selectedRefund && (
            <div className="space-y-3.5 py-1 text-xs">
              <div className="bg-muted/60 p-3.5 rounded-xl space-y-2.5 border border-border/60" data-tour="refund-detail-info">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("common.status")}:</span>
                  <MetaBadge meta={refundStatusMeta(selectedRefund.status)} />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.orderCode")}</span>
                  <span className="font-mono font-bold text-foreground">
                    {selectedRefund.order?.orderCode || (selectedRefund.orderId ? `#${selectedRefund.orderId}` : EMPTY_VALUE)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.payments.detail.refundTxnId")}:</span>
                  <span className="font-mono font-bold text-foreground">
                    {selectedRefund.transactionId || `RF-${selectedRefund.id}`}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("common.customer")}:</span>
                  <span className="font-medium text-foreground">
                    {selectedRefund.customer?.fullName || EMPTY_VALUE} {selectedRefund.customer?.phoneNumber ? `(${selectedRefund.customer.phoneNumber})` : ""}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.payments.refund.table.amount")}:</span>
                  <span className="font-mono font-bold text-base text-emerald-600">
                    {formatCurrency(selectedRefund.amount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.payments.refund.detail.receivingBank")}:</span>
                  <span className="font-semibold text-foreground">
                    {selectedRefund.bankName} ({selectedRefund.bankCode})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.payments.bank.accountNumber")}:</span>
                  <span className="font-mono font-bold text-foreground">
                    {selectedRefund.accountNumber || EMPTY_VALUE}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.payments.bank.accountHolder")}:</span>
                  <span className="font-semibold uppercase text-foreground">
                    {selectedRefund.accountHolderName || EMPTY_VALUE}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.bankTransferRef")}</span>
                  {cleanTransferRef(selectedRefund.bankTransferRef) ? (
                    <span className="font-mono font-bold text-emerald-600">
                      {cleanTransferRef(selectedRefund.bankTransferRef)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">{t("admin.refunds.page.detail.noTransferRef")}</span>
                  )}
                </div>
                {selectedRefund.rejectionReason && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.payments.rejectionReason")}:</span>
                    <span className="text-rose-600 font-medium">
                      {selectedRefund.rejectionReason}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("admin.refunds.page.detail.requestedAt")}</span>
                  <span className="font-mono">{formatDateTime(selectedRefund.requestedAt)}</span>
                </div>
                {selectedRefund.processedAt && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.refunds.page.detail.processedAt")}</span>
                    <span className="font-mono">{formatDateTime(selectedRefund.processedAt)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-border/40 space-y-1.5" data-tour="refund-detail-reason">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium">{t("admin.payments.refund.detail.originalReason")}:</span>
                    {cleanReason(selectedRefund.reason).includes("[Bồi thường sự cố") && (
                      <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-300 text-[10px] py-0 px-1.5 font-semibold">
                        {t("admin.refunds.page.detail.compensationDropBadge")}
                      </Badge>
                    )}
                  </div>
                  <p className="p-2.5 rounded-lg bg-background border border-border/60 text-foreground/90 italic leading-relaxed whitespace-pre-wrap">
                    {cleanReason(selectedRefund.reason) ? `"${cleanReason(selectedRefund.reason)}"` : EMPTY_VALUE}
                  </p>
                </div>
              </div>

              {/* Ảnh đính kèm từ khách hàng (nếu có) */}
              {getCustomerAttachment(selectedRefund) ? (
                <div className="space-y-1.5 p-3 rounded-xl bg-card border border-border/80" data-tour="refund-detail-customer-proof">
                  <span className="font-semibold text-foreground flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-blue-600">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {t("admin.refunds.page.detail.customerProof")}:
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                      className="text-primary hover:underline text-[11px] flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {t("admin.refunds.page.zoom")}
                    </button>
                  </span>
                  <div className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30">
                    <img
                      src={getCustomerAttachment(selectedRefund)!}
                      alt={t("admin.refunds.page.detail.customerProof")}
                      className="w-full max-h-64 object-contain rounded-md bg-white cursor-pointer hover:opacity-95 transition-opacity"
                      onClick={() => setViewingProofUrl(getCustomerAttachment(selectedRefund)!)}
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-muted/40 text-muted-foreground text-center text-[11px] italic" data-tour="refund-detail-customer-proof">
                  {t("admin.refunds.page.detail.noCustomerProof")}
                </div>
              )}

              {/* Ảnh minh chứng chuyển khoản từ Admin (nếu có) */}
              {getAdminProof(selectedRefund) ? (
                <div className="space-y-1.5 p-3 rounded-xl bg-card border border-border/80" data-tour="refund-detail-transfer-proof">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-primary" />
                    {t("admin.refunds.page.transferProof")}:
                  </span>
                  <div className="relative rounded-lg overflow-hidden border border-border/60 bg-muted/30">
                    <img
                      src={getAdminProof(selectedRefund)!}
                      alt={t("admin.refunds.page.transferProof")}
                      className="w-full max-h-64 object-contain rounded-md bg-white cursor-pointer hover:opacity-95 transition-opacity"
                      onClick={() => setViewingProofUrl(getAdminProof(selectedRefund)!)}
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      asChild
                    >
                      <a href={getAdminProof(selectedRefund)!} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-3.5 h-3.5" /> {t("admin.refunds.page.detail.openOriginal")}
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-muted/40 text-muted-foreground text-center text-[11px] italic" data-tour="refund-detail-transfer-proof">
                  {t("admin.refunds.page.detail.noTransferProof")}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleCloseModal}>
              {t("button.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* LIGHTBOX XEM ẢNH MINH CHỨNG PHÓNG TO */}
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

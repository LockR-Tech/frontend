import type { AdminRefund, CustomerSummary } from "~/types/admin/reporting";

const IMAGE_PROOF_REGEX =
  /\s*\[Ảnh minh chứng:\s*(https?:\/\/[^\s\]]+|data:image\/[^;]+;base64,[^\s\]]+)\]/gi;

/** Trích xuất URL ảnh minh chứng khách hàng: ưu tiên `customerAttachmentUrl`, fallback parse từ `reason`. */
export function getCustomerAttachment(r?: AdminRefund | null): string | null {
  if (!r) return null;
  if (r.customerAttachmentUrl && r.customerAttachmentUrl.trim().length > 0) {
    return r.customerAttachmentUrl;
  }
  if (r.reason) {
    const match = r.reason.match(
      /\[Ảnh minh chứng:\s*(https?:\/\/[^\s\]]+|data:image\/[^;]+;base64,[^\s\]]+)\]/i,
    );
    if (match?.[1]) return match[1];
  }
  return null;
}

/** Tách bỏ phần URL ảnh đính kèm trong nội dung lý do để hiển thị văn bản sạch. */
export function cleanReason(reason?: string | null): string {
  if (!reason) return "";
  return reason.replace(IMAGE_PROOF_REGEX, "").trim();
}

/** Trích xuất URL ảnh UNC từ admin: ưu tiên `proofImageUrl`, fallback parse từ `bankTransferRef`. */
export function getAdminProof(r?: AdminRefund | null): string | null {
  if (!r) return null;
  if (r.proofImageUrl && r.proofImageUrl.trim().length > 0) return r.proofImageUrl;
  if (r.bankTransferRef) {
    const match = r.bankTransferRef.match(/https?:\/\/[^\s|]+/i);
    if (match) return match[0];
  }
  return null;
}

/** Tách bỏ URL ảnh trong mã giao dịch để hiển thị mã GD thuần. */
export function cleanTransferRef(ref?: string | null): string {
  if (!ref) return "";
  return ref
    .replace(/\s*\|\s*https?:\/\/[^\s|]+/gi, "")
    .replace(/https?:\/\/[^\s|]+/gi, "")
    .trim();
}

/** Phiếu chi bồi thường sự cố rơi kiện: payment-service ghi lý do "[Bồi thường sự cố DPI-…] …". */
export function compensationIncidentCode(reason?: string | null): string | null {
  const match = (reason || "").match(/\[Bồi thường sự cố ([^\]]+)\]/);
  return match ? match[1].trim() : null;
}

export function isCompensationRefund(
  refund?: Pick<AdminRefund, "reason" | "transactionId"> | null,
): boolean {
  if (!refund) return false;
  if ((refund.transactionId || "").startsWith("RF-CMP-")) return true;
  return (refund.reason || "").includes("[Bồi thường sự cố");
}

export type RefundBaseKind = "declaredValue" | "paidAmount" | "orderTotal";

export interface RefundRateInfo {
  isCompensation: boolean;
  percent: number | null;
  baseAmount: number | null;
  baseKind: RefundBaseKind | null;
}

function positiveNum(value?: number | null): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function parseVndNumber(raw?: string | null): number | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Tính số tiền gốc của đơn và tỷ lệ % hoàn tiền dựa vào đơn/thanh toán. */
export function getRefundRateInfo(refund?: AdminRefund | null): RefundRateInfo {
  if (!refund) {
    return { isCompensation: false, percent: null, baseAmount: null, baseKind: null };
  }
  const isCompensation = isCompensationRefund(refund);
  const reason = refund.reason || "";

  let baseAmount: number | null = null;
  let baseKind: RefundBaseKind | null = null;

  if (isCompensation) {
    const declared =
      positiveNum(refund.order?.parcelDeclaredValue) ??
      parseVndNumber(reason.match(/giá trị khai báo\s+([\d.,]+)\s*đ/i)?.[1]);
    if (declared != null) {
      baseAmount = declared;
      baseKind = "declaredValue";
    } else if (positiveNum(refund.order?.totalPrice) != null) {
      baseAmount = positiveNum(refund.order?.totalPrice);
      baseKind = "orderTotal";
    } else if (positiveNum(refund.order?.paidAmount) != null) {
      baseAmount = positiveNum(refund.order?.paidAmount);
      baseKind = "paidAmount";
    }
  } else {
    const paid = positiveNum(refund.order?.paidAmount) ?? positiveNum(refund.paymentAmount);
    if (paid != null) {
      baseAmount = paid;
      baseKind = "paidAmount";
    } else if (positiveNum(refund.order?.totalPrice) != null) {
      baseAmount = positiveNum(refund.order?.totalPrice);
      baseKind = "orderTotal";
    }
  }

  let percent = positiveNum(refund.refundPercentage);
  if (percent == null && isCompensation) {
    const pctMatch =
      reason.match(/=\s*(\d+(?:[.,]\d+)?)\s*%/i) ??
      reason.match(/Hoàn\s+(\d+(?:[.,]\d+)?)\s*%/i);
    if (pctMatch?.[1]) {
      const parsed = Number(pctMatch[1].replace(",", "."));
      if (Number.isFinite(parsed) && parsed > 0) percent = parsed;
    }
  }
  if (percent == null && baseAmount != null && positiveNum(refund.amount) != null) {
    percent = Math.round((refund.amount / baseAmount) * 1000) / 10;
  }

  return { isCompensation, percent, baseAmount, baseKind };
}

export function formatRefundPercent(percent?: number | null): string | null {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent <= 0) return null;
  const rounded = Math.round(percent * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

export function buildRefundOrderPath(refund: Pick<AdminRefund, "orderId" | "order">): string | null {
  const targetOrderId = refund.order?.id ?? refund.orderId;
  return targetOrderId ? `/admin/orders/${targetOrderId}` : null;
}

export function buildRefundUserPath(
  userId?: number | null,
  tab: "refunds" | "orders" = "refunds",
): string | null {
  if (!userId) return null;
  return `/admin/users/${userId}?tab=${tab}`;
}

export function buildRefundIncidentPath(
  incidentCode: string | null | undefined,
  orderCode?: string | null,
): string | null {
  if (!incidentCode) return null;
  if (orderCode) {
    return `/admin/drone-incidents?order=${encodeURIComponent(orderCode)}`;
  }
  return "/admin/drone-incidents";
}

export interface RefundUserSummary {
  key: string;
  userId: number | null;
  customer: CustomerSummary | null;
  totalCount: number;
  completedCount: number;
  pendingCount: number;
  rejectedCount: number;
  failedCount: number;
  completedAmount: number;
  pendingAmount: number;
  totalAmount: number;
  latestRequestedAt: string | null;
  latestRefund: AdminRefund;
  refunds: AdminRefund[];
}

function toTimestamp(value?: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function summaryKeyOf(refund: AdminRefund): { key: string; userId: number | null } {
  const resolvedUserId = refund.userId ?? refund.customer?.id ?? null;
  if (resolvedUserId != null) {
    return { key: `user:${resolvedUserId}`, userId: resolvedUserId };
  }
  const fallback =
    refund.customer?.phoneNumber?.trim() ||
    refund.customer?.email?.trim() ||
    refund.accountNumber?.trim() ||
    `ticket-${refund.id}`;
  return { key: `guest:${fallback}`, userId: null };
}

/** Nhóm danh sách phiếu hoàn theo người dùng, giữ bản mới nhất trước ở mỗi nhóm và sắp xếp theo lần gần nhất. */
export function groupRefundsByUser(refunds: AdminRefund[]): RefundUserSummary[] {
  const map = new Map<string, RefundUserSummary>();

  for (const refund of refunds) {
    const { key, userId } = summaryKeyOf(refund);
    const amount = Number(refund.amount) || 0;
    const existing = map.get(key);

    if (!existing) {
      map.set(key, {
        key,
        userId,
        customer: refund.customer ?? null,
        totalCount: 1,
        completedCount: refund.status === "COMPLETED" ? 1 : 0,
        pendingCount: refund.status === "PENDING" ? 1 : 0,
        rejectedCount: refund.status === "REJECTED" ? 1 : 0,
        failedCount: refund.status === "FAILED" ? 1 : 0,
        completedAmount: refund.status === "COMPLETED" ? amount : 0,
        pendingAmount: refund.status === "PENDING" ? amount : 0,
        totalAmount: amount,
        latestRequestedAt: refund.requestedAt ?? refund.processedAt ?? null,
        latestRefund: refund,
        refunds: [refund],
      });
      continue;
    }

    if (!existing.customer && refund.customer) {
      existing.customer = refund.customer;
    }
    existing.totalCount += 1;
    existing.totalAmount += amount;
    if (refund.status === "COMPLETED") {
      existing.completedCount += 1;
      existing.completedAmount += amount;
    } else if (refund.status === "PENDING") {
      existing.pendingCount += 1;
      existing.pendingAmount += amount;
    } else if (refund.status === "REJECTED") {
      existing.rejectedCount += 1;
    } else if (refund.status === "FAILED") {
      existing.failedCount += 1;
    }
    existing.refunds.push(refund);

    const currentTs = toTimestamp(existing.latestRequestedAt);
    const nextTs = toTimestamp(refund.requestedAt ?? refund.processedAt);
    if (nextTs > currentTs || (nextTs === currentTs && refund.id > existing.latestRefund.id)) {
      existing.latestRequestedAt = refund.requestedAt ?? refund.processedAt ?? existing.latestRequestedAt;
      existing.latestRefund = refund;
    }
  }

  for (const summary of map.values()) {
    summary.refunds.sort((a, b) => {
      const diff =
        toTimestamp(b.requestedAt ?? b.processedAt) -
        toTimestamp(a.requestedAt ?? a.processedAt);
      return diff !== 0 ? diff : b.id - a.id;
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const diff = toTimestamp(b.latestRequestedAt) - toTimestamp(a.latestRequestedAt);
    return diff !== 0 ? diff : b.latestRefund.id - a.latestRefund.id;
  });
}

/** Lọc danh sách người dùng có lịch sử hoàn tiền theo tên, SĐT, email, ID user, mã đơn, mã GD hoặc mã phiếu. */
export function filterRefundUserSummaries(
  summaries: RefundUserSummary[],
  rawQuery: string,
): RefundUserSummary[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return summaries;
  return summaries.filter((item) => {
    const fields = [
      item.customer?.fullName,
      item.customer?.phoneNumber,
      item.customer?.email,
      item.userId != null ? `#${item.userId}` : "",
      item.userId != null ? String(item.userId) : "",
      ...item.refunds.flatMap((r) => [
        `#${r.id}`,
        String(r.id),
        r.order?.orderCode,
        r.orderId != null ? `#${r.orderId}` : "",
        r.transactionId,
        r.paymentReferenceId,
        `#${r.paymentId}`,
        cleanTransferRef(r.bankTransferRef),
        compensationIncidentCode(r.reason),
      ]),
    ];
    return fields.some((value) => (value || "").toLowerCase().includes(q));
  });
}

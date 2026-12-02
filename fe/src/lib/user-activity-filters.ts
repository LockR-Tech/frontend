import type { AssistantConversationView } from "~/stores/apis/admin/knowledge";
import type { LockerReportResponse } from "~/stores/apis/admin/lockerOps";
import type { AdminNotificationResponse } from "~/types";
import type { FeedbackDTO } from "~/types/admin/feedback";
import type { PointTransactionDTO } from "~/types/admin/loyalty";
import type { AdminRefund } from "~/types/admin/reporting";

const norm = (value: unknown): string => String(value ?? "").trim().toLowerCase();

const includesAny = (query: string, fields: unknown[]): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((field) => norm(field).includes(q));
};

export function filterRefunds(
  list: AdminRefund[],
  { q = "" }: { q?: string },
): AdminRefund[] {
  if (!q.trim()) return list;
  return list.filter((item) =>
    includesAny(q, [
      item.id,
      `#${item.id}`,
      item.paymentId,
      item.paymentReferenceId,
      item.orderId,
      item.order?.orderCode,
      item.transactionId,
      item.bankTransferRef,
      item.reason,
    ]),
  );
}

export function filterLoyaltyHistory(
  list: PointTransactionDTO[],
  { q = "", type = "ALL" }: { q?: string; type?: string },
): PointTransactionDTO[] {
  return list.filter((tx) => {
    if (type !== "ALL" && (tx.type ?? "").toUpperCase() !== type.toUpperCase()) {
      return false;
    }
    return includesAny(q, [
      tx.id,
      tx.type,
      tx.orderId,
      tx.orderId != null ? `#${tx.orderId}` : "",
      tx.points,
    ]);
  });
}

export function filterFeedbacks(
  list: FeedbackDTO[],
  {
    q = "",
    ratingFilter = "ALL",
  }: { q?: string; ratingFilter?: "ALL" | "5" | "4_PLUS" | "LOW" },
): FeedbackDTO[] {
  return list.filter((fb) => {
    if (ratingFilter === "5" && fb.rating !== 5) return false;
    if (ratingFilter === "4_PLUS" && fb.rating < 4) return false;
    if (ratingFilter === "LOW" && fb.rating > 3) return false;
    return includesAny(q, [
      fb.id,
      `#${fb.id}`,
      fb.comment,
      fb.orderCode,
      fb.relatedOrderId,
      fb.relatedOrderId != null ? `#${fb.relatedOrderId}` : "",
    ]);
  });
}

export function filterReports(
  list: LockerReportResponse[],
  { q = "", status = "ALL" }: { q?: string; status?: string },
): LockerReportResponse[] {
  return list.filter((r) => {
    if (status !== "ALL" && (r.status ?? "").toUpperCase() !== status.toUpperCase()) {
      return false;
    }
    return includesAny(q, [
      r.id,
      `#${r.id}`,
      r.title,
      r.description,
      r.lockerCode,
      r.lockerName,
      r.lockerId,
      r.boxNumber,
    ]);
  });
}

export function filterNotifications(
  list: AdminNotificationResponse[],
  { q = "", referenceType = "ALL" }: { q?: string; referenceType?: string },
): AdminNotificationResponse[] {
  return list.filter((n) => {
    if (
      referenceType !== "ALL" &&
      (n.referenceType ?? "SYSTEM").toUpperCase() !== referenceType.toUpperCase()
    ) {
      return false;
    }
    return includesAny(q, [
      n.id,
      n.title,
      n.message,
      n.type,
      n.referenceType,
      n.referenceId,
      n.relatedOrderId,
      n.relatedOrderId != null ? `#${n.relatedOrderId}` : "",
    ]);
  });
}

export function filterAssistantConversations(
  list: AssistantConversationView[],
  { q = "", replyState = "ALL" }: { q?: string; replyState?: "ALL" | "ANSWERED" | "REFUSED" },
): AssistantConversationView[] {
  return list.filter((c) => {
    if (replyState === "REFUSED" && !c.lastAnswerRefused) return false;
    if (replyState === "ANSWERED" && (c.lastAnswerRefused || !c.lastAnswer?.trim())) return false;
    return includesAny(q, [
      c.id,
      `#${c.id}`,
      c.userId,
      `#${c.userId}`,
      c.title,
      c.lastAnswer,
    ]);
  });
}

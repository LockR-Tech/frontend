import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Package } from "lucide-react";
import { useOrderBriefs, type OrderBrief } from "~/stores/apis/admin/orderBriefs";

/**
 * Tham chiếu tới một đơn trong bảng nhật ký: hiện MÃ ĐƠN (ORD-…) và mở trang chi tiết đơn (F1-G17) — không hiện
 * id nội bộ kiểu "Đơn #223". Chưa tải được mã thì tạm hiện "#id".
 */
export function OrderRef({
  orderId,
  brief,
  className = "",
}: {
  orderId: number | string;
  brief?: OrderBrief | null;
  className?: string;
}) {
  const { t } = useTranslation();
  const code = brief?.orderCode || `#${orderId}`;
  return (
    <Link
      to={`/admin/orders/${orderId}`}
      onClick={(event) => event.stopPropagation()}
      title={t("admin.orders.openOrderTitle", { code })}
      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-primary hover:underline ${className}`}
    >
      <Package className="h-3 w-3 shrink-0" />
      {code}
    </Link>
  );
}

/** Chỉ chữ mã đơn (ORD-…) cho một id — tự tra mã; dùng trong link / nhãn có sẵn kiểu riêng. */
export function OrderCode({ orderId }: { orderId: number | string }) {
  const briefs = useOrderBriefs([orderId]);
  return <>{briefs.get(Number(orderId))?.orderCode ?? `#${orderId}`}</>;
}

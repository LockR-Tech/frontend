import { useTranslation } from "react-i18next";
import { formatCurrency } from "~/lib/report-format";
import { cn } from "~/lib/utils";
import type { AdminOrder } from "~/types/admin/reporting";
import { moneyOf } from "../storage-utils";

/**
 * Tiền của đơn lưu kho: tiền đơn + phí quá hạn − đã trả = còn thiếu. Nhãn trạng thái tính theo số còn thiếu
 * (không theo `paymentStatus`), để "Đã trả đủ" không bao giờ đứng cạnh một khoản còn nợ.
 */
export function StorageMoneySummary({ order, className }: { order: AdminOrder; className?: string }) {
  const { t } = useTranslation();
  const money = moneyOf(order);
  const rows = [
    { key: "base", label: t("admin.storage.money.orderPrice"), value: formatCurrency(money.base) },
    { key: "overtime", label: t("admin.storage.money.overtimeFee"), value: formatCurrency(money.overtime) },
    { key: "paid", label: t("admin.storage.money.paid"), value: `− ${formatCurrency(money.paid)}` },
  ];
  return (
    <div className={cn("min-w-[170px] space-y-1.5", className)}>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-xs">
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="text-right tabular-nums text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
      {money.owed > 0 ? (
        <p className="rounded-md bg-amber-500/10 px-2 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
          {t("admin.storage.money.owed", { amount: formatCurrency(money.owed) })}
        </p>
      ) : (
        <p className="rounded-md bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {t("admin.storage.money.settled")}
        </p>
      )}
    </div>
  );
}

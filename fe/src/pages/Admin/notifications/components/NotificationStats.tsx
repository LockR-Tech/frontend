import { Bell, BellOff, CheckCheck, Clock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "~/components/ui/card";
import { clickableCardProps } from "~/lib/clickable-card";
import { NotificationStatus } from "~/types/admin/enums";
import type { NotificationStats as Stats, NotificationStatusFilter } from "../hooks/useNotifications";

interface NotificationStatsProps {
  stats: Stats;
  isLoading: boolean;
  /** Trạng thái danh sách đang lọc; bấm thẻ để lọc đúng những thông báo được đếm. */
  status: NotificationStatusFilter;
  onSelect: (status: NotificationStatusFilter) => void;
}

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ElementType;
  isLoading: boolean;
  description?: string;
  active: boolean;
  onClick: () => void;
}

function StatCard({ title, value, icon: Icon, isLoading, description, active, onClick }: StatCardProps) {
  return (
    <Card {...clickableCardProps(onClick, active, "border border-border/50 shadow-sm bg-card")}>
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10 shrink-0">
            <Icon size={16} className="text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground font-medium truncate">{title}</p>
            {isLoading ? (
              <div className="h-5 w-12 bg-muted rounded animate-pulse mt-1" />
            ) : (
              <p className="text-xl font-bold text-foreground">{value}</p>
            )}
            {description && (
              <p className="text-xs text-muted-foreground/70 mt-0.5">{description}</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Chỉ các chỉ số tính được từ dữ liệu thật (notification-service không có kênh/tỷ lệ gửi).
export function NotificationStats({ stats, isLoading, status, onSelect }: NotificationStatsProps) {
  const { t } = useTranslation();
  const card = (value: NotificationStatusFilter) => ({ active: status === value, onClick: () => onSelect(value) });

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
      <StatCard
        title={t("admin.notifications.stats.total")}
        value={stats.total}
        icon={Bell}
        isLoading={isLoading}
        {...card("ALL")}
      />
      <StatCard
        title={t("admin.notifications.stats.unread")}
        value={stats.unread}
        icon={BellOff}
        isLoading={isLoading}
        {...card(NotificationStatus.UNREAD)}
      />
      <StatCard
        title={t("admin.notifications.stats.read")}
        value={stats.read}
        icon={CheckCheck}
        isLoading={isLoading}
        {...card(NotificationStatus.READ)}
      />
      <StatCard
        title={t("admin.notifications.stats.avgReadTime")}
        value={stats.averageReadMinutes != null ? `${stats.averageReadMinutes}m` : "—"}
        icon={Clock}
        isLoading={isLoading}
        {...card(NotificationStatus.READ)}
        active={false}
        description={t("admin.notifications.stats.minutes")}
      />
    </div>
  );
}

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Plus } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: React.ComponentType<{ size?: number }>;
  };
  className?: string;
  /** Nút phụ đặt cạnh tiêu đề (ví dụ "Xem quy trình xử lý"), nằm trước `action`. */
  children?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  action,
  className,
  children,
}: PageHeaderProps) {
  const Icon = action?.icon || Plus;
  const actionButton = action && (
    <Button
      size="sm"
      onClick={action.onClick}
      className="h-9 px-3.5 bg-primary text-primary-foreground hover:opacity-90 shadow-xs font-medium shrink-0"
    >
      <Icon size={16} />
      <span className="ml-1.5">{action.label}</span>
    </Button>
  );

  return (
    <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5 mb-6", className)}>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {description && <p className="text-xs text-muted-foreground mt-1">{description}</p>}
      </div>

      {children ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {children}
          {actionButton}
        </div>
      ) : (
        actionButton
      )}
    </div>
  );
}

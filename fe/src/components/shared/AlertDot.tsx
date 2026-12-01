import { cn } from "~/lib/utils";

interface AlertDotProps {
  /** Đọc cho trình đọc màn hình và hiện khi rê chuột. */
  label: string;
  className?: string;
  /** Viền tách chấm khỏi nền phía sau (vd. `ring-sidebar-background`). */
  ringClassName?: string;
}

/**
 * Chấm đỏ nhấp nháy báo "có việc cần vào kiểm tra ngay" — dùng trên sidebar và các tab trong trang.
 * Người bật "giảm chuyển động" chỉ thấy chấm đứng yên.
 */
export function AlertDot({ label, className, ringClassName = "ring-background" }: AlertDotProps) {
  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className={cn("relative inline-flex h-2.5 w-2.5 shrink-0", className)}
    >
      <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 motion-safe:animate-ping" />
      <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500 ring-2", ringClassName)} />
    </span>
  );
}

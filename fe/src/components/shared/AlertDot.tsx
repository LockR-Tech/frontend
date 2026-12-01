import { cn } from "~/lib/utils";

interface AlertDotProps {
  /** Đọc cho trình đọc màn hình và hiện khi rê chuột. */
  label: string;
  className?: string;
  /** Viền cùng màu nền phía sau để chấm tách khỏi icon (vd. `ring-sidebar-background`). */
  ringClassName?: string;
  /** Đứng trong dòng chữ (vd. trước mã đơn trong bảng) thay vì đè lên góc icon. */
  inline?: boolean;
}

/**
 * Chấm báo "có việc cần vào kiểm tra ngay" — cùng kiểu chấm trên nút chuông thông báo ở Header.
 * Mặc định đè lên góc trên-phải của icon: đặt trong phần tử bọc icon có `relative`.
 */
export function AlertDot({ label, className, ringClassName = "ring-background", inline = false }: AlertDotProps) {
  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className={cn(
        "h-2 w-2 shrink-0 rounded-full bg-rose-500",
        inline ? "inline-block align-middle" : cn("absolute -top-0.5 -right-0.5 ring-2", ringClassName),
        className,
      )}
    />
  );
}

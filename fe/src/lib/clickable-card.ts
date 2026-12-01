import type { KeyboardEvent } from "react";
import { cn } from "~/lib/utils";

/**
 * Thuộc tính để một thẻ số bấm được (chuột + Enter / Space) và mở danh sách tạo nên con số đó.
 * `active`: danh sách đang lọc đúng theo thẻ này.
 */
export function clickableCardProps(onOpen: () => void, active = false, className?: string) {
  return {
    role: "button" as const,
    tabIndex: 0,
    "aria-pressed": active,
    onClick: onOpen,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onOpen();
    },
    className: cn(
      "cursor-pointer transition-all hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
      active && "border-primary ring-1 ring-primary",
    ),
  };
}

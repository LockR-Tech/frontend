import { isDoorOpen, isDroneCell, isXlCell } from "~/lib/lockerLayoutHelper";
import type { CellResponse } from "~/stores/apis/admin/lockerOps";

/** Điều kiện của từng con số về ô — dùng chung cho số đếm và danh sách khi bấm vào số. */
export const BOX_FILTERS = {
  ALL: () => true,
  AVAILABLE: (c: CellResponse) => c.status === "AVAILABLE",
  IN_USE: (c: CellResponse) => ["OCCUPIED", "IN_USE", "RESERVED"].includes(c.status),
  FAULT: (c: CellResponse) => c.status === "FAULT",
  PENDING_CHECK: (c: CellResponse) => c.status === "PENDING_CHECK",
  SUSPENDED: (c: CellResponse) => c.status === "OUT_OF_SERVICE" || c.status === "CLEANING",
  DRONE: (c: CellResponse) => isDroneCell(c),
  XL: (c: CellResponse) => isXlCell(c),
  DOOR_OPEN: (c: CellResponse) => isDoorOpen(c),
} satisfies Record<string, (c: CellResponse) => boolean>;

export type BoxFilter = keyof typeof BOX_FILTERS;

export function isBoxFilter(value: string | null): value is BoxFilter {
  return value != null && value in BOX_FILTERS;
}

import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { AppLoading } from "~/components/ui/app-loading";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronUp, ChevronDown } from "lucide-react";
import { cn } from "~/lib/utils";
import { DataTablePagination } from "./DataTablePagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";

interface ServerPaginationProps {
  pageIndex: number;
  pageSize: number;
  pageCount: number;
  totalRows: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  pageSize?: number;
  className?: string;
  emptyMessage?: string;
  isLoading?: boolean;
  serverPagination?: ServerPaginationProps;
  /** Thu gọn padding/cỡ chữ ô bảng để hiển thị gọn trên màn hình nhỏ mà không cần kéo ngang. */
  compact?: boolean;
  /** Bấm vào dòng (trừ các nút, ô tích, công tắc nằm trong dòng). */
  onRowClick?: (row: TData) => void;
}

const INTERACTIVE_IN_ROW =
  'a, button, input, label, [role="checkbox"], [role="switch"], [role="menuitem"]';

export function DataTable<TData, TValue>({
  columns,
  data,
  pageSize = 10,
  className,
  emptyMessage,
  isLoading = false,
  serverPagination,
  compact = false,
  onRowClick,
}: DataTableProps<TData, TValue>) {
  const { t } = useTranslation();
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    ...(serverPagination
      ? {
          manualPagination: true,
          pageCount: serverPagination.pageCount,
          getPaginationRowModel: getPaginationRowModel(),
          onPaginationChange: (updater) => {
            const current = {
              pageIndex: serverPagination.pageIndex,
              pageSize: serverPagination.pageSize,
            };
            const next =
              typeof updater === "function" ? updater(current) : updater;
            if (next.pageSize !== current.pageSize) {
              serverPagination.onPageSizeChange(next.pageSize);
            } else if (next.pageIndex !== current.pageIndex) {
              serverPagination.onPageChange(next.pageIndex);
            }
          },
          // Dữ liệu chỉ là một trang của server: sắp xếp phía client chỉ đảo thứ tự
          // trang đang xem, gây hiểu nhầm — tắt hẳn, thứ tự do server quyết định.
          manualSorting: true,
          enableSorting: false,
          state: {
            pagination: {
              pageIndex: serverPagination.pageIndex,
              pageSize: serverPagination.pageSize,
            },
          },
        }
      : {
          getPaginationRowModel: getPaginationRowModel(),
          getSortedRowModel: getSortedRowModel(),
          onSortingChange: setSorting,
          state: { sorting },
          initialState: { pagination: { pageSize } },
        }),
  });

  if (isLoading) {
    return (
      <div className="w-full rounded-xl border border-border bg-card p-6">
        <AppLoading size={96} />
      </div>
    );
  }

  if (data.length === 0) {
    const emptyState = (
      <div className="w-full rounded-xl border border-border bg-card p-12">
        <div className="flex flex-col items-center justify-center text-muted-foreground/60">
          <svg
            className="w-16 h-16 mb-4 text-muted-foreground/40"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <p className="text-lg font-medium text-muted-foreground">{emptyMessage ?? t("common.noData")}</p>
          <p className="text-sm text-muted-foreground/60 mt-1">
            {t("table.emptyHint")}
          </p>
        </div>
      </div>
    );

    // Trang server rỗng nhưng không phải trang đầu (vd. `?page=N` cũ sau khi lọc) —
    // vẫn giữ thanh phân trang để người dùng quay lại được.
    if (
      serverPagination &&
      (serverPagination.pageIndex > 0 || serverPagination.totalRows > 0)
    ) {
      return (
        <div className={cn("space-y-4", className)}>
          {emptyState}
          <DataTablePagination
            table={table}
            totalRowsOverride={serverPagination.totalRows}
          />
        </div>
      );
    }

    return emptyState;
  }

  return (
    <div className={cn("space-y-4", className)}>
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="bg-secondary/60 border-b border-border hover:bg-secondary/60"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn(
                      "text-muted-foreground font-semibold uppercase",
                      compact
                        ? "h-9 text-[10.5px] tracking-wide py-2 px-1.5 first:pl-3 last:pr-3 whitespace-nowrap"
                        : "text-xs tracking-wider py-3 px-4 first:pl-6 last:pr-6",
                    )}
                  >
                    {header.isPlaceholder ? null : (
                      <div
                        className={cn(
                          "flex items-center gap-1",
                          header.column.getCanSort() &&
                            "cursor-pointer select-none hover:text-foreground"
                        )}
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                        {header.column.getIsSorted() === "asc" && (
                          <ChevronUp size={14} className="text-primary" />
                        )}
                        {header.column.getIsSorted() === "desc" && (
                          <ChevronDown size={14} className="text-primary" />
                        )}
                      </div>
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row, index) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  onClick={
                    onRowClick
                      ? (event) => {
                          const target = event.target as HTMLElement;
                          // Menu/dialog mở qua portal vẫn nổi bọt theo cây React tới dòng này.
                          if (!event.currentTarget.contains(target)) return;
                          if (target.closest(INTERACTIVE_IN_ROW)) return;
                          onRowClick(row.original);
                        }
                      : undefined
                  }
                  className={cn(
                    "border-b border-border/60 transition-colors duration-150 bg-card",
                    "hover:bg-secondary/50",
                    onRowClick && "cursor-pointer",
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        "text-card-foreground",
                        compact
                          ? "py-2 px-1.5 text-xs first:pl-3 last:pr-3"
                          : "py-2.5 px-4 text-sm first:pl-6 last:pr-6",
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination
        table={table}
        totalRowsOverride={serverPagination?.totalRows}
      />
    </div>
  );
}

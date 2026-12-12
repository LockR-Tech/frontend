import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { History } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { TableToolbar } from "~/components/shared/data-table";
import { useGetActionLogsQuery, type ActionLogParams } from "~/stores/apis/admin/auditLogs";
import { ActivityFilterBar } from "~/pages/Admin/users/components/ActivityFilterBar";
import { ActionLogTable } from "./ActionLogTable";

const TARGET_TYPES = [
  "ORDER",
  "LOCKER",
  "BOX",
  "REPORT",
  "SCHEDULE",
  "DEVICE",
  "INSTALLATION",
  "DRONE",
  "DRONE_ORDER",
  "DRONE_DELIVERY",
  "RECOVERY",
  "USER",
] as const;

/**
 * Nhật ký thao tác của MỘT tủ, MỘT drone hoặc MỘT người dùng (F3-G16) — hỗ trợ tìm tức thì từ 1 ký tự.
 */
export function ActionLogPanel({
  scope,
  title,
}: {
  scope: Pick<ActionLogParams, "lockerId" | "targetType" | "targetId" | "actorUserId">;
  title?: string;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [targetType, setTargetType] = useState("ALL");

  const scopeKey = `${scope.lockerId ?? ""}|${scope.targetType ?? ""}|${scope.targetId ?? ""}|${scope.actorUserId ?? ""}`;
  useEffect(() => {
    setPage(0);
  }, [scopeKey, query, targetType]);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setQuery("");
      return;
    }
    const timer = setTimeout(() => setQuery(trimmed), 150);
    return () => clearTimeout(timer);
  }, [search]);

  const effectiveTargetType =
    scope.targetType ?? (targetType === "ALL" ? undefined : targetType);

  const { data, isFetching, refetch } = useGetActionLogsQuery(
    {
      ...scope,
      ...(effectiveTargetType ? { targetType: effectiveTargetType } : {}),
      ...(query ? { q: query } : {}),
      page,
      size: pageSize,
    },
    // Nhật ký thao tác không có tin realtime ⇒ tự làm mới mỗi 30 giây (và khi quay lại tab).
    { refetchOnMountOrArgChange: true, refetchOnFocus: true, pollingInterval: 30_000 },
  );
  const result = data?.data;

  const hasFilters = Boolean(search || (!scope.targetType && targetType !== "ALL"));

  return (
    <Card className="border border-border/80 shadow-xs">
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          {title ?? t("admin.auditLogs.panelTitle")}
        </CardTitle>
        <TableToolbar onRefresh={() => void refetch()} />
      </CardHeader>
      <CardContent>
        <ActivityFilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder={t("admin.auditLogs.searchPlaceholder")}
          hasActiveFilters={hasFilters}
          onClear={() => {
            setSearch("");
            setTargetType("ALL");
          }}
          selects={
            scope.targetType
              ? []
              : [
                  {
                    value: targetType,
                    onChange: setTargetType,
                    placeholder: t("admin.auditLogs.filter.target"),
                    widthClass: "w-44",
                    options: [
                      { value: "ALL", label: t("admin.auditLogs.filter.allTargets") },
                      ...TARGET_TYPES.map((type) => ({
                        value: type,
                        label: t(`admin.auditLogs.targets.${type}`, { defaultValue: type }),
                      })),
                    ],
                  },
                ]
          }
        />
        <ActionLogTable
          rows={result?.content ?? []}
          isLoading={isFetching && !result}
          page={page}
          pageSize={pageSize}
          totalPages={result?.totalPages ?? 0}
          totalElements={result?.totalElements ?? 0}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(0);
          }}
          hideTarget={scope.targetType === "DRONE" && scope.targetId != null}
        />
      </CardContent>
    </Card>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { PageHeader } from "~/components/shared/page-header";
import { Input } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { TooltipProvider } from "~/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  useGetBusinessSettingsQuery,
  type SettingScope,
} from "~/stores/apis/admin/businessSettings";
import { DEFAULT_SCOPE, SCOPE_TABS, isSettingScope, scopeTitle } from "./constants";
import { ScopeSettingsPanel } from "./ScopeSettingsPanel";
import { SimulationClusterCard } from "./SimulationClusterCard";
import { AuditHistorySheet } from "./AuditHistorySheet";
import { collectChanges, type DraftMap, type ScopeDrafts } from "./setting-utils";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";
import { useTranslation } from "react-i18next";

/**
 * Cấu hình quy tắc nghiệp vụ (ADR-0005): giá, phí, thời hạn, SLA, giới hạn… của từng
 * service. Mọi quy tắc, nhóm, kiểu dữ liệu và ràng buộc đều lấy từ API theo scope.
 */
export default function BusinessSettingsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeScope: SettingScope = isSettingScope(tabParam) ? tabParam : DEFAULT_SCOPE;

  // Bản nháp giữ ở cấp trang để chuyển tab không mất thay đổi chưa lưu.
  const [drafts, setDrafts] = useState<ScopeDrafts>({});
  const [search, setSearch] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyKey, setHistoryKey] = useState<string | null>(null);

  const openHistory = useCallback((key: string | null) => {
    setHistoryKey(key);
    setHistoryOpen(true);
  }, []);

  const handleTabChange = (value: string) => {
    if (!isSettingScope(value)) return;
    setHistoryKey(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", value);
        next.delete("group");
        return next;
      },
      { replace: true },
    );
  };

  // Mục đang lọc nằm trên URL (?group=) để tải lại trang / gửi link vẫn giữ; đổi tab thì bỏ lọc.
  const activeGroupId = searchParams.get("group");
  const handleGroupChange = useCallback(
    (id: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("group", id);
          else next.delete("group");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setDraft = useCallback((scope: SettingScope, key: string, raw: string) => {
    setDrafts((prev) => ({ ...prev, [scope]: { ...prev[scope], [key]: raw } }));
  }, []);

  const revertDraft = useCallback((scope: SettingScope, key: string) => {
    setDrafts((prev) => {
      const current = prev[scope];
      if (!current || !(key in current)) return prev;
      const next = { ...current };
      delete next[key];
      return { ...prev, [scope]: next };
    });
  }, []);

  const clearDrafts = useCallback((scope: SettingScope) => {
    setDrafts((prev) => ({ ...prev, [scope]: {} }));
  }, []);

  // Cảnh báo khi đóng/tải lại trang lúc còn bản nháp.
  const hasDrafts = Object.values(drafts).some((d) => d && Object.keys(d).length > 0);
  useEffect(() => {
    if (!hasDrafts) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasDrafts]);

  // Rời trang trong app (sidebar, breadcrumb, Back…) cũng phải hỏi trước khi bỏ bản nháp
  const leaveGuard = useUnsavedChangesGuard(hasDrafts);
  const draftScopes = SCOPE_TABS.filter(
    (tab) => Object.keys(drafts[tab.scope] ?? {}).length > 0,
  ).map((tab) => tab.title);

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-5 pb-6">
        <PageHeader
          title={t("admin.settings.business.title")}
          description={t("admin.settings.business.description")}
          className="mb-0"
        />

        {/* Cụm "Giả lập & demo" (F3-G14): tắt/bật hàng loạt mọi cờ giả lập ở các service */}
        <SimulationClusterCard />

        <Tabs value={activeScope} onValueChange={handleTabChange} className="space-y-5">
          <div className="space-y-3">
            <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
              <TabsList data-tour="settings-tabs" className="h-auto w-max gap-1 rounded-xl border border-border/50 bg-muted/60 p-1">
                {SCOPE_TABS.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <TabsTrigger
                      key={tab.scope}
                      value={tab.scope}
                      data-tour={`settings-tab-${tab.scope}`} /* "settings-tab-order" "settings-tab-locker" "settings-tab-payment" "settings-tab-iot" "settings-tab-auth" "settings-tab-loyalty" "settings-tab-store" "settings-tab-assistant" */
                      className="gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm"
                    >
                      <Icon className="h-4 w-4" />
                      {tab.title}
                      <TabDirtyBadge scope={tab.scope} drafts={drafts[tab.scope]} />
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </div>

            <div className="flex items-center gap-2">
              <div data-tour="settings-search" className="relative min-w-0 flex-1 sm:max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("admin.settings.business.searchPlaceholder")}
                  aria-label={t("admin.settings.business.searchAria")}
                  className="h-9 pl-9 pr-8"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground"
                    aria-label={t("admin.settings.business.clearSearch")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {SCOPE_TABS.map((tab) => (
            <TabsContent key={tab.scope} value={tab.scope} className="mt-0">
              <ScopeSettingsPanel
                tab={tab}
                drafts={drafts[tab.scope]}
                search={search}
                activeGroupId={activeGroupId}
                onActiveGroupChange={handleGroupChange}
                onDraftChange={setDraft}
                onRevertDraft={revertDraft}
                onClearDrafts={clearDrafts}
                onShowHistory={openHistory}
              />
            </TabsContent>
          ))}
        </Tabs>

        <AuditHistorySheet
          open={historyOpen}
          scope={activeScope}
          scopeTitle={scopeTitle(activeScope)}
          filterKey={historyKey}
          onFilterKeyChange={setHistoryKey}
          onOpenChange={setHistoryOpen}
        />

        <AlertDialog
          open={leaveGuard.blocked}
          onOpenChange={(open) => !open && leaveGuard.cancel()}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("admin.settings.business.leave.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {draftScopes.length > 0
                  ? t("admin.settings.business.leave.descriptionGroups", {
                      groups: `“${draftScopes.join("”, “")}”`,
                    })
                  : t("admin.settings.business.leave.descriptionCurrent")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("admin.settings.business.leave.stay")}</AlertDialogCancel>
              <Button
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={leaveGuard.proceed}
              >
                {t("admin.settings.business.leave.confirm")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}

/** Số thay đổi chưa lưu của một tab (chỉ đọc cache khi tab đó có bản nháp). */
function TabDirtyBadge({ scope, drafts }: { scope: SettingScope; drafts: DraftMap | undefined }) {
  const { t } = useTranslation();
  const hasDrafts = !!drafts && Object.keys(drafts).length > 0;
  const { data } = useGetBusinessSettingsQuery(scope, { skip: !hasDrafts });
  const count = useMemo(() => {
    if (!hasDrafts) return 0;
    const settings = Array.isArray(data?.data) ? data.data : null;
    return settings ? collectChanges(settings, drafts).length : Object.keys(drafts).length;
  }, [data, drafts, hasDrafts]);

  if (count === 0) return null;
  return (
    <span
      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white"
      aria-label={t("admin.settings.panel.unsavedCount", { count })}
    >
      {count}
    </span>
  );
}

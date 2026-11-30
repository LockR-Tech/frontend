import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { History, PlugZap, RefreshCw, Save, SearchX, SlidersHorizontal } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { ErrorState } from "~/components/ui/error-state";
import {
  useGetBusinessSettingsQuery,
  useResetBusinessSettingMutation,
  useUpdateBusinessSettingsMutation,
  type SettingScope,
  type SettingView,
} from "~/stores/apis/admin/businessSettings";
import type { ScopeTab } from "./constants";
import { SettingRow } from "./SettingRow";
import { SettingGroupFilter } from "./SettingGroupFilter";
import { findGroup, groupId, groupOptions, visibleGroups } from "./group-filter";
import { groupIcon } from "./group-icons";
import { SaveChangesDialog } from "./SaveChangesDialog";
import {
  collectChanges,
  getApiErrorMessage,
  groupSettings,
  isUnsupportedScopeError,
  matchesSearch,
  settingLabel,
  toPayloadValue,
  type DraftMap,
} from "./setting-utils";
import { useTranslation } from "react-i18next";

interface ScopeSettingsPanelProps {
  tab: ScopeTab;
  drafts: DraftMap | undefined;
  search: string;
  onDraftChange: (scope: SettingScope, key: string, raw: string) => void;
  onRevertDraft: (scope: SettingScope, key: string) => void;
  onClearDrafts: (scope: SettingScope) => void;
  /** `null` = lịch sử cả nhóm. */
  onShowHistory: (key: string | null) => void;
  /**
   * Chỉ hiện các quy tắc có khoá bắt đầu bằng một trong `keyPrefixes` hoặc nằm trong `keys` — dùng khi
   * nhúng một phần quy tắc vào trang khác (vd. trang Điều khiển bay). Không lọc theo tên nhóm vì tên nhóm
   * đổi theo ngôn ngữ. Bỏ trống cả hai = mọi quy tắc của scope.
   */
  keyPrefixes?: string[];
  keys?: string[];
  /** Mục đang lọc (xem `groupId`). Truyền kèm `onActiveGroupChange` thì hiện thanh lọc nhanh. */
  activeGroupId?: string | null;
  onActiveGroupChange?: (id: string | null) => void;
}

/** Chiều cao header dính của trang quản trị (h-16) và khoảng cách thanh lọc – danh sách. */
const HEADER_HEIGHT = 64;
const LIST_GAP = 8;

export function ScopeSettingsPanel({
  tab,
  drafts,
  search,
  onDraftChange,
  onRevertDraft,
  onClearDrafts,
  onShowHistory,
  keyPrefixes: onlyKeyPrefixes,
  keys: onlyKeys,
  activeGroupId,
  onActiveGroupChange,
}: ScopeSettingsPanelProps) {
  const { t } = useTranslation();
  const { scope } = tab;
  const { data, error, isLoading, isFetching, refetch } = useGetBusinessSettingsQuery(scope);
  const [updateSettings, { isLoading: saving }] = useUpdateBusinessSettingsMutation();
  const [resetSetting] = useResetBusinessSettingMutation();
  const [resettingKey, setResettingKey] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const settings = useMemo<SettingView[]>(() => {
    const all = Array.isArray(data?.data) ? data.data : [];
    if (!onlyKeyPrefixes?.length && !onlyKeys?.length) return all;
    return all.filter(
      (s) => onlyKeyPrefixes?.some((prefix) => s.key.startsWith(prefix)) || onlyKeys?.includes(s.key),
    );
  }, [data, onlyKeyPrefixes, onlyKeys]);
  const changes = useMemo(() => collectChanges(settings, drafts), [settings, drafts]);
  const invalidCount = changes.filter((c) => c.error).length;
  const overriddenCount = settings.filter((s) => s.overridden).length;

  const allGroups = useMemo(
    () => groupSettings(settings, t("admin.settings.groups.other")),
    [settings, t],
  );
  const matches = useCallback((s: SettingView) => matchesSearch(s, search), [search]);
  // Mã mục lạ (link cũ) coi như không lọc; trang nhúng không truyền onActiveGroupChange thì không có thanh lọc.
  const activeGroup = onActiveGroupChange ? findGroup(allGroups, activeGroupId) : null;
  const activeId = activeGroup ? groupId(activeGroup) : null;
  const groups = useMemo(
    () => visibleGroups(allGroups, activeId, matches),
    [allGroups, activeId, matches],
  );
  const options = useMemo(
    () => groupOptions(allGroups, matches, new Set(changes.map((c) => c.setting.key))),
    [allGroups, matches, changes],
  );
  const shownSettings = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const hiddenChanges = changes.filter((c) => !shownSettings.includes(c.setting)).length;
  // Đang lọc một mục mà từ khoá chỉ khớp ở mục khác ⇒ gợi ý xem tất cả.
  const matchesElsewhere =
    activeId && shownSettings.length === 0 ? options.reduce((sum, o) => sum + o.count, 0) : 0;

  const filterRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const handleGroupChange = useCallback(
    (id: string | null) => {
      onActiveGroupChange?.(id);
      // Đang cuộn sâu thì đưa đầu danh sách về ngay dưới thanh lọc.
      requestAnimationFrame(() => {
        const bar = filterRef.current;
        const list = listRef.current;
        if (!bar || !list) return;
        const gap = list.getBoundingClientRect().top - (HEADER_HEIGHT + bar.offsetHeight + LIST_GAP);
        if (gap >= 0) return;
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollBy({ top: gap, behavior: reduceMotion ? "auto" : "smooth" });
      });
    },
    [onActiveGroupChange],
  );

  const handleDraftChange = useCallback(
    (key: string, raw: string) => onDraftChange(scope, key, raw),
    [onDraftChange, scope],
  );
  const handleRevertDraft = useCallback(
    (key: string) => onRevertDraft(scope, key),
    [onRevertDraft, scope],
  );

  const handleReset = useCallback(
    async (setting: SettingView) => {
      setResettingKey(setting.key);
      try {
        await resetSetting({ scope, key: setting.key }).unwrap();
        onRevertDraft(scope, setting.key);
        toast.success(t("admin.settings.panel.resetSuccess", { label: settingLabel(setting) }));
      } catch (err) {
        toast.error(getApiErrorMessage(err, t("admin.settings.panel.resetFailed")));
      } finally {
        setResettingKey(null);
      }
    },
    [onRevertDraft, resetSetting, scope, t],
  );

  const handleSave = async () => {
    if (changes.length === 0 || invalidCount > 0) return;
    const values = Object.fromEntries(
      changes.map((c) => [c.setting.key, toPayloadValue(c.setting, c.raw)]),
    );
    try {
      await updateSettings({ scope, values }).unwrap();
      onClearDrafts(scope);
      setConfirmOpen(false);
      toast.success(t("admin.settings.panel.saveSuccess", { count: changes.length, scope: tab.title }));
    } catch (err) {
      setConfirmOpen(false);
      toast.error(getApiErrorMessage(err, t("admin.settings.panel.saveFailed")));
    }
  };

  const Icon = tab.icon;

  return (
    <div className="space-y-4">
      {/* Tiêu đề nhóm */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div data-tour="settings-panel-head" className="flex min-w-0 items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">{tab.title}</h2>
            <p className="text-xs text-muted-foreground">{tab.description}</p>
            {settings.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("admin.settings.panel.summary", { rules: settings.length, overridden: overriddenCount })}
              </p>
            )}
          </div>
        </div>
        <div data-tour="settings-panel-actions" className="flex shrink-0 gap-2 self-start">
          <Button data-tour="settings-history-btn" variant="outline" size="sm" onClick={() => onShowHistory(null)}>
            <History className="h-4 w-4" />
            {t("admin.settings.panel.history")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {t("button.refresh")}
          </Button>
        </div>
      </div>

      {onActiveGroupChange && allGroups.length > 1 && (
        <SettingGroupFilter
          ref={filterRef}
          options={options}
          activeId={activeId}
          shown={shownSettings.length}
          total={settings.length}
          onChange={handleGroupChange}
        />
      )}

      <div ref={listRef} className="space-y-4">
        {isLoading ? (
          <SettingsSkeleton />
        ) : error && settings.length === 0 ? (
          isUnsupportedScopeError(error) ? (
            <UnsupportedScope title={tab.title} onRetry={() => refetch()} retrying={isFetching} />
          ) : (
            <ErrorState
              variant="card"
              title={t("admin.settings.panel.loadFailedTitle")}
              message={getApiErrorMessage(error, t("admin.settings.panel.loadFailedMessage"))}
              onRetry={() => refetch()}
            />
          )
        ) : settings.length === 0 ? (
          <Card className="border-dashed shadow-none">
            <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
              <SlidersHorizontal className="h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm font-medium">{t("admin.settings.panel.emptyTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("admin.settings.panel.emptyMessage")}</p>
            </CardContent>
          </Card>
        ) : groups.length === 0 ? (
          <Card className="border-dashed shadow-none">
            <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
              <SearchX className="h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm font-medium">{t("admin.settings.panel.noMatchTitle")}</p>
              <p className="text-xs text-muted-foreground">
                {activeGroup
                  ? t("admin.settings.groupFilter.noMatchInGroup", { query: search.trim(), group: activeGroup.name })
                  : t("admin.settings.panel.noMatchMessage", { query: search.trim() })}
              </p>
              {matchesElsewhere > 0 && (
                <Button variant="outline" size="sm" className="mt-2" onClick={() => handleGroupChange(null)}>
                  {t("admin.settings.groupFilter.showElsewhere", { count: matchesElsewhere })}
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          groups.map((group, groupIndex) => {
            const GroupIcon = groupIcon(group.id);
            return (
              <Card
                key={group.name}
                data-tour={groupIndex === 0 ? "settings-rule-group" : undefined}
                className="overflow-hidden border-border/60"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-4 py-2.5 sm:px-6">
                  <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
                    <GroupIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    {group.name}
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    {t("admin.settings.panel.ruleCount", { count: group.items.length })}
                  </span>
                </div>
                <div className="divide-y divide-border/60">
                  {group.items.map((setting, rowIndex) => (
                    <SettingRow
                      key={setting.key}
                      first={groupIndex === 0 && rowIndex === 0}
                      setting={setting}
                      draft={drafts?.[setting.key]}
                      resetting={resettingKey === setting.key}
                      disabled={saving}
                      onDraftChange={handleDraftChange}
                      onRevertDraft={handleRevertDraft}
                      onReset={handleReset}
                      onShowHistory={onShowHistory}
                    />
                  ))}
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Thanh lưu dính đáy màn hình */}
      {changes.length > 0 && (
        <div className="sticky bottom-4 z-30 pt-2">
          <div
            role="status"
            className="mx-auto flex max-w-3xl flex-col gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:flex-row sm:items-center sm:justify-between sm:px-4"
          >
            <div className="text-sm">
              <span className="font-semibold text-foreground">
                {t("admin.settings.panel.unsavedCount", { count: changes.length })}
              </span>
              {invalidCount > 0 && (
                <span className="text-destructive">
                  {" · "}
                  {t("admin.settings.panel.invalidCount", { count: invalidCount })}
                </span>
              )}
              {hiddenChanges > 0 && (
                <span className="block text-xs text-muted-foreground">
                  {t("admin.settings.panel.hiddenCount", { count: hiddenChanges })}
                </span>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => onClearDrafts(scope)} disabled={saving}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={saving || invalidCount > 0}>
                <Save className="h-4 w-4" />
                {t("common.saveChanges")}
              </Button>
            </div>
          </div>
        </div>
      )}

      <SaveChangesDialog
        open={confirmOpen && changes.length > 0}
        scopeTitle={tab.title}
        changes={changes}
        saving={saving}
        onOpenChange={setConfirmOpen}
        onConfirm={handleSave}
      />
    </div>
  );
}

function UnsupportedScope({
  title,
  retrying,
  onRetry,
}: {
  title: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card className="border-dashed shadow-none">
      <CardContent className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <div className="rounded-full bg-muted p-3">
          <PlugZap className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="text-base font-semibold text-foreground">{t("admin.settings.panel.unsupportedTitle")}</h3>
        <p className="max-w-md text-sm text-muted-foreground">
          {t("admin.settings.panel.unsupportedMessage", { title })}
        </p>
        <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
          <RefreshCw className={retrying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          {t("admin.settings.panel.recheck")}
        </Button>
      </CardContent>
    </Card>
  );
}

function SettingsSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4" aria-busy="true" aria-label={t("admin.settings.panel.loadingAria")}>
      {[0, 1].map((card) => (
        <Card key={card} className="overflow-hidden border-border/60">
          <div className="border-b border-border/60 bg-muted/40 px-4 py-3 sm:px-6">
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="divide-y divide-border/60">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="grid gap-x-8 gap-y-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
              >
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-full max-w-md" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

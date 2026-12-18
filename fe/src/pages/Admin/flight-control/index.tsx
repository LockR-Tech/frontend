import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { CloudSun, CloudSunRain, FlaskConical, OctagonPause, Drone as DroneIcon } from "lucide-react";
import { PageHeader } from "~/components/shared/page-header";
import { scrollToList } from "~/lib/scroll-to-list";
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
import { Card, CardContent } from "~/components/ui/card";
import { Switch } from "~/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { TooltipProvider } from "~/components/ui/tooltip";
import {
  useGetBusinessSettingsQuery,
  useUpdateBusinessSettingsMutation,
  type SettingScope,
} from "~/stores/apis/admin/businessSettings";
import {
  useGetFlightBlockSummaryQuery,
  useGetFlightStationsQuery,
} from "~/stores/apis/admin/droneFlightControl";
import i18n from "~/utils/i18n";
import { AuditHistorySheet } from "../settings/AuditHistorySheet";
import type { ScopeTab } from "../settings/constants";
import { ScopeSettingsPanel } from "../settings/ScopeSettingsPanel";
import { getApiErrorMessage, type DraftMap } from "../settings/setting-utils";
import { FlightBlocksTable, type FlightBlocksPreset } from "./FlightBlocksTable";
import { STATIONS_REFRESH_MS, StationsSection } from "./StationsSection";
import { SuspensionLogTable } from "./SuspensionLogTable";
import { BLOCK_CAUSES, causeLabel, causeTone } from "./labels";
import { ProcessLink } from "~/components/shared/ProcessLink";

const FLIGHTS_SUSPENDED_KEY = "app.order.drone-flights-suspended";
const WEATHER_CHECK_KEY = "app.drone.weather.check-enabled";
// Quy tắc thời tiết của order-service (OrderSettingsCatalog, khoá `app.drone.weather.*`) + vài quy tắc bay lẻ
// trong nhóm "Giao hàng drone". Lọc theo khoá chứ không theo tên nhóm vì tên nhóm được dịch theo ngôn ngữ.
const RULE_KEY_PREFIXES = ["app.drone.weather.", "app.drone.blackbox."];
const RULE_KEYS = [
  "app.order.drone-flight-start-hour",
  "app.order.drone-flight-end-hour",
  "app.order.drone-min-preflight-battery-percent",
  // Nắp ô đã mở nhưng drone chỉ nhả hàng khi camera đo độ cao tới mã ArUco ô đích ≤ ngưỡng này (mặc định 50 cm).
  "app.drone.delivery.release-max-height-cm",
  "app.drone.delivery.release-height-timeout-seconds",
  "app.order.drone-return-min-battery-percent",
  // F1-G19: quá hạn này sau khi thả hàng mà chưa xác nhận drone về trạm ⇒ drone chuyển lỗi + phiếu sự cố.
  "app.order.drone-return-timeout-minutes",
  // F1-G30: drone đứng yên / mất tín hiệu quá số phút này giữa chuyến ⇒ tự mở sự cố "Drone dừng bất thường",
  // báo mọi KTV đang trực trong bán kính (không ai thì mở rộng tới bán kính tối đa).
  "app.order.drone-stall-minutes",
  "app.order.drone-recovery-offer-radius-km",
  "app.order.drone-recovery-offer-max-radius-km",
];

/** Số lần chặn bay trên thẻ tính trong bấy nhiêu giờ gần nhất. */
const SUMMARY_HOURS = 24;

const RULES_TAB: ScopeTab = {
  scope: "order",
  icon: CloudSun,
  get title() {
    return i18n.t("admin.flightControl.rules.title");
  },
  get description() {
    return i18n.t("admin.flightControl.rules.description");
  },
};

/**
 * Thời tiết & điều khiển bay: tắt bay toàn hệ thống, dừng / mở từng trạm, xem trạm nào bay được,
 * lịch sử chặn bay và ngưỡng thời tiết. Ngưỡng và công tắc chung là quy tắc nghiệp vụ scope `order`.
 */
export default function FlightControlPage() {
  const { t } = useTranslation();
  const stations = useGetFlightStationsQuery(undefined, { pollingInterval: STATIONS_REFRESH_MS });
  const stationList = stations.data?.data;
  const stationName = useCallback(
    (lockerId: number | null) => {
      if (lockerId == null) return "—";
      const station = stationList?.find((s) => s.lockerId === lockerId);
      return station?.name ?? station?.code ?? `#${lockerId}`;
    },
    [stationList],
  );

  // Bấm số lần chặn bay (theo nguyên nhân / theo trạm) ⇒ lịch sử chặn bay lọc đúng những lần được đếm.
  const [tab, setTab] = useState("blocks");
  const [blocksPreset, setBlocksPreset] = useState<{ value: FlightBlocksPreset; seq: number } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const showBlocks = useCallback((value: FlightBlocksPreset) => {
    setBlocksPreset((prev) => ({ value, seq: (prev?.seq ?? 0) + 1 }));
    setTab("blocks");
    scrollToList(tabsRef.current);
  }, []);

  // Bản nháp ngưỡng thời tiết (cùng cơ chế trang Cấu hình nghiệp vụ).
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const setDraft = useCallback((_scope: SettingScope, key: string, raw: string) => {
    setDrafts((prev) => ({ ...prev, [key]: raw }));
  }, []);
  const revertDraft = useCallback((_scope: SettingScope, key: string) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  const clearDrafts = useCallback(() => setDrafts({}), []);
  const openHistory = useCallback((key: string | null) => {
    setHistoryKey(key);
    setHistoryOpen(true);
  }, []);

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-5 pb-6">
        <PageHeader
          title={t("admin.flightControl.title")}
          description={t("admin.flightControl.description")}
          className="mb-0"
        >
          <ProcessLink process="admin-flight-pause" data-tour="flight-process" className="h-9" />
        </PageHeader>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="flex flex-col gap-4">
            <GlobalSuspensionCard />
            <WeatherCheckCard />
          </div>
          <BlockSummaryCard onOpen={(cause) => showBlocks({ cause, hours: SUMMARY_HOURS })} />
        </div>

        <StationsSection
          stations={stations}
          onShowBlocks={(lockerId) => showBlocks({ lockerId, hours: SUMMARY_HOURS })}
        />

        <Tabs ref={tabsRef} value={tab} onValueChange={setTab} className="space-y-4 scroll-mt-20">
          <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <TabsList className="h-auto w-max gap-1 rounded-xl border border-border/50 bg-muted/60 p-1" data-tour="flight-tabs">
              <TabsTrigger value="blocks" className="rounded-lg px-3 py-2 text-xs sm:text-sm" data-tour="flight-tab-blocks">
                {t("admin.flightControl.tabs.blocks")}
              </TabsTrigger>
              <TabsTrigger value="logs" className="rounded-lg px-3 py-2 text-xs sm:text-sm" data-tour="flight-tab-logs">
                {t("admin.flightControl.tabs.logs")}
              </TabsTrigger>
              <TabsTrigger value="rules" className="rounded-lg px-3 py-2 text-xs sm:text-sm" data-tour="flight-tab-rules">
                {t("admin.flightControl.tabs.rules")}
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="blocks" className="mt-0">
            <FlightBlocksTable key={blocksPreset?.seq ?? 0} stationName={stationName} preset={blocksPreset?.value} />
          </TabsContent>
          <TabsContent value="logs" className="mt-0">
            <SuspensionLogTable stationName={stationName} />
          </TabsContent>
          <TabsContent value="rules" className="mt-0" data-tour="flight-rules">
            <ScopeSettingsPanel
              tab={RULES_TAB}
              drafts={drafts}
              search=""
              keyPrefixes={RULE_KEY_PREFIXES}
              keys={RULE_KEYS}
              onDraftChange={setDraft}
              onRevertDraft={revertDraft}
              onClearDrafts={clearDrafts}
              onShowHistory={openHistory}
            />
          </TabsContent>
        </Tabs>

        <AuditHistorySheet
          open={historyOpen}
          scope="order"
          scopeTitle={RULES_TAB.title}
          filterKey={historyKey}
          onFilterKeyChange={setHistoryKey}
          onOpenChange={setHistoryOpen}
        />
      </div>
    </TooltipProvider>
  );
}

/** Công tắc tắt bay toàn hệ thống (quy tắc `app.order.drone-flights-suspended`). */
function GlobalSuspensionCard() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetBusinessSettingsQuery("order");
  const [updateSettings, { isLoading: saving }] = useUpdateBusinessSettingsMutation();
  const [pending, setPending] = useState<boolean | null>(null);
  const setting = useMemo(
    () => (Array.isArray(data?.data) ? data.data.find((s) => s.key === FLIGHTS_SUSPENDED_KEY) : undefined),
    [data],
  );
  const suspended = setting?.value === "true";

  const apply = async () => {
    if (pending == null) return;
    try {
      await updateSettings({ scope: "order", values: { [FLIGHTS_SUSPENDED_KEY]: pending } }).unwrap();
      toast.success(pending ? t("admin.flightControl.global.suspendedToast") : t("admin.flightControl.global.resumedToast"));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t("admin.flightControl.global.failed")));
    } finally {
      setPending(null);
    }
  };

  return (
    <Card className={suspended ? "border-amber-500/50 bg-amber-500/5" : undefined} data-tour="flight-global">
      <CardContent className="flex h-full items-start gap-4 p-5">
        <div className={`rounded-lg p-2 ${suspended ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/10 text-emerald-700"}`}>
          {suspended ? <OctagonPause className="h-5 w-5" /> : <DroneIcon className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{t("admin.flightControl.global.title")}</p>
          <p className="text-sm text-muted-foreground">
            {isLoading
              ? t("admin.flightControl.global.loading")
              : suspended
                ? t("admin.flightControl.global.on")
                : t("admin.flightControl.global.off")}
          </p>
        </div>
        <Switch
          checked={suspended}
          disabled={isLoading || saving || !setting}
          onCheckedChange={(checked) => setPending(checked)}
          aria-label={t("admin.flightControl.global.title")}
        />
      </CardContent>
      <AlertDialog open={pending != null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending ? t("admin.flightControl.global.confirmSuspendTitle") : t("admin.flightControl.global.confirmResumeTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending ? t("admin.flightControl.global.confirmSuspend") : t("admin.flightControl.global.confirmResume")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>{t("common.cancel")}</AlertDialogCancel>
            <Button
              className={pending ? "bg-amber-600 text-white hover:bg-amber-700" : undefined}
              onClick={apply}
              disabled={saving}
            >
              {pending ? t("admin.flightControl.global.suspendAction") : t("admin.flightControl.global.resumeAction")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/**
 * Bật / tắt kiểm tra thời tiết (quy tắc `app.drone.weather.check-enabled`). Tắt để thử nghiệm khi trời mưa bão:
 * server vẫn lấy dự báo để hiển thị nhưng không chặn đặt đơn, phóng drone, không dừng trạm. Admin tự bật lại.
 */
function WeatherCheckCard() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetBusinessSettingsQuery("order");
  const [updateSettings, { isLoading: saving }] = useUpdateBusinessSettingsMutation();
  const [pending, setPending] = useState<boolean | null>(null);
  const setting = useMemo(
    () => (Array.isArray(data?.data) ? data.data.find((s) => s.key === WEATHER_CHECK_KEY) : undefined),
    [data],
  );
  const enabled = setting?.value !== "false";
  const off = Boolean(setting) && !enabled;

  const apply = async () => {
    if (pending == null) return;
    try {
      await updateSettings({ scope: "order", values: { [WEATHER_CHECK_KEY]: pending } }).unwrap();
      toast.success(pending ? t("admin.flightControl.weatherCheck.enabledToast") : t("admin.flightControl.weatherCheck.disabledToast"));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t("admin.flightControl.weatherCheck.failed")));
    } finally {
      setPending(null);
    }
  };

  return (
    <Card className={off ? "border-amber-500/50 bg-amber-500/5" : undefined} data-tour="flight-weather-check">
      <CardContent className="flex h-full items-start gap-4 p-5">
        <div className={`rounded-lg p-2 ${off ? "bg-amber-500/15 text-amber-700" : "bg-sky-500/10 text-sky-700"}`}>
          {off ? <FlaskConical className="h-5 w-5" /> : <CloudSunRain className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{t("admin.flightControl.weatherCheck.title")}</p>
          <p className={`text-sm ${off ? "font-medium text-amber-800" : "text-muted-foreground"}`}>
            {isLoading
              ? t("admin.flightControl.weatherCheck.loading")
              : off
                ? t("admin.flightControl.weatherCheck.off")
                : t("admin.flightControl.weatherCheck.on")}
          </p>
        </div>
        <Switch
          checked={enabled}
          disabled={isLoading || saving || !setting}
          onCheckedChange={(checked) => setPending(checked)}
          aria-label={t("admin.flightControl.weatherCheck.title")}
        />
      </CardContent>
      <AlertDialog open={pending != null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending
                ? t("admin.flightControl.weatherCheck.confirmEnableTitle")
                : t("admin.flightControl.weatherCheck.confirmDisableTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? t("admin.flightControl.weatherCheck.confirmEnable")
                : t("admin.flightControl.weatherCheck.confirmDisable")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>{t("common.cancel")}</AlertDialogCancel>
            <Button
              className={pending ? undefined : "bg-amber-600 text-white hover:bg-amber-700"}
              onClick={apply}
              disabled={saving}
            >
              {pending ? t("admin.flightControl.weatherCheck.enableAction") : t("admin.flightControl.weatherCheck.disableAction")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/** Số lần bị chặn bay theo nguyên nhân trong 24 giờ qua. */
function BlockSummaryCard({ onOpen }: { onOpen: (cause: string) => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useGetFlightBlockSummaryQuery(SUMMARY_HOURS, { pollingInterval: STATIONS_REFRESH_MS });
  const counts = data?.data ?? {};
  return (
    <Card data-tour="flight-block-summary">
      <CardContent className="space-y-3 p-5">
        <p className="font-semibold">{t("admin.flightControl.summary.title")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BLOCK_CAUSES.map((cause) => (
            <button
              key={cause}
              type="button"
              onClick={() => onOpen(cause)}
              className={`rounded-lg border p-3 text-left transition-all hover:shadow-md ${causeTone(cause)}`}
            >
              <p className="text-2xl font-bold tabular-nums">{isLoading ? "…" : (counts[cause] ?? 0)}</p>
              <p className="text-xs">{causeLabel(cause)}</p>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

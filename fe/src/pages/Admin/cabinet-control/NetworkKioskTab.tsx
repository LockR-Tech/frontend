import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { toast } from "sonner";
import {
  ArrowRightLeft, Globe, Home, Monitor, RefreshCw, RotateCcw, Save, ScanSearch, Trash2, Wifi, WifiOff, Wrench,
} from "lucide-react";
import { Switch } from "~/components/ui/switch";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { formatDateTime } from "~/lib/datetime";
import {
  useCabinetKioskMutation,
  useCabinetWifiMutation,
  useGetCabinetNetworkQuery,
  type KioskMode,
  type KioskState,
  type WifiAction,
  type WifiCurrent,
  type WifiStatus,
} from "~/stores/apis/admin/cabinetControl";

const K = "admin.cabinetControl.network";
const KK = "admin.cabinetControl.kiosk";
// Mỗi lần hỏi là một lệnh MQTT tới Pi (nmcli đọc danh sách sóng) — không hỏi dày như bảng nắp.
const NETWORK_POLL_MS = 15000;

/** Sóng 0–100 % ⇒ nhãn + màu, cùng ngưỡng với màn kỹ thuật trên kiosk. */
function signalLevel(signal: number | null | undefined) {
  if (signal == null) return { key: `${K}.signal.unknown`, bar: "bg-slate-300", text: "text-slate-500" };
  if (signal >= 70) return { key: `${K}.signal.strong`, bar: "bg-emerald-500", text: "text-emerald-700" };
  if (signal >= 45) return { key: `${K}.signal.fair`, bar: "bg-amber-500", text: "text-amber-700" };
  return { key: `${K}.signal.weak`, bar: "bg-rose-500", text: "text-rose-700" };
}

function SignalBar({ signal }: { signal: number | null | undefined }) {
  const { t } = useTranslation();
  const level = signalLevel(signal);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded bg-slate-200">
        <div className={`h-full ${level.bar}`} style={{ width: `${Math.max(4, signal ?? 0)}%` }} />
      </div>
      <span className={`text-xs font-medium ${level.text}`}>
        {signal != null ? `${signal}% · ` : ""}{t(level.key)}
      </span>
    </div>
  );
}

type Confirm = { title: string; description: string; onConfirm: () => Promise<void> } | null;

export function NetworkKioskTab({
  lockerId, kiosk, canEdit,
}: {
  lockerId: number;
  kiosk: KioskState | undefined;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const { data, refetch, isFetching } = useGetCabinetNetworkQuery(lockerId, { pollingInterval: NETWORK_POLL_MS });
  const [wifi] = useCabinetWifiMutation();
  const [kioskCmd] = useCabinetKioskMutation();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const live = data?.data?.live;
  const lastReport = data?.data?.lastReport;
  const status: WifiStatus | undefined = live?.accepted ? live.result?.result : undefined;
  const [visibleOverride, setVisibleOverride] = useState<WifiStatus["visible"] | null>(null);
  useEffect(() => setVisibleOverride(null), [lockerId]);
  const visible = visibleOverride ?? status?.visible ?? [];
  const current: WifiCurrent | undefined = status?.current ?? lastReport?.network;

  /** Gửi lệnh, báo kết quả; trả kết quả Pi khi tủ nhận lệnh. */
  const send = async (key: string, label: string, p: Promise<{ data?: { accepted?: boolean; message?: string; result?: unknown } }>) => {
    setBusy(key);
    try {
      const res = await p;
      const body = res.data;
      if (body?.accepted) {
        toast.success(t("admin.cabinetControl.run.sent", { label }));
        return body.result as { result?: unknown } | undefined;
      }
      toast.error(body?.message || t("admin.cabinetControl.run.failed", { label }));
    } catch (e) {
      const msg = (e as { data?: { message?: string } })?.data?.message;
      toast.error(msg || t("admin.cabinetControl.run.sendFailed", { label }));
    } finally {
      setBusy(null);
    }
    return undefined;
  };

  const wifiCmd = (action: WifiAction, label: string, body?: Record<string, unknown>) =>
    send(`wifi-${action}-${String(body?.name ?? body?.ssid ?? "")}`, label,
      wifi({ lockerId, action, body }).unwrap()).then((r) => {
      refetch();
      return r;
    });

  const scan = async () => {
    const r = await wifiCmd("scan", t(`${K}.scan`));
    const nets = (r?.result as { visible?: WifiStatus["visible"] } | undefined)?.visible;
    if (nets) setVisibleOverride(nets);
  };

  return (
    <div className="space-y-6">
      <WifiCurrentCard
        t={t}
        liveOk={!!live?.accepted}
        liveMessage={live && !live.accepted ? live.message : null}
        loading={!data && isFetching}
        current={current}
        reportedAt={!live?.accepted ? lastReport?.receivedAt ?? null : null}
        status={status}
        refreshing={isFetching}
        onRefresh={() => { setVisibleOverride(null); refetch(); }}
      />

      {status && (
        <SavedNetworks
          t={t}
          status={status}
          visible={visible}
          canEdit={canEdit}
          busy={busy}
          onSwitch={(name) => setConfirm({
            title: t(`${K}.confirmSwitchTitle`, { name }),
            description: t(`${K}.confirmSwitchBody`, { name, current: status.current.connection ?? "—" }),
            onConfirm: async () => { await wifiCmd("switch", t(`${K}.switchLabel`, { name }), { name }); },
          })}
          onDelete={(name) => setConfirm({
            title: t(`${K}.confirmDeleteTitle`, { name }),
            description: t(`${K}.confirmDeleteBody`),
            onConfirm: async () => { await wifiCmd("delete", t(`${K}.deleteLabel`, { name }), { name }); },
          })}
          onPriority={(name, priority) => wifiCmd("priority", t(`${K}.priorityLabel`, { name }), { name, priority })}
        />
      )}

      {status && (
        <NearbyNetworks
          t={t}
          visible={visible}
          saved={status.saved}
          canEdit={canEdit}
          busy={busy}
          onScan={scan}
          onAdd={(ssid, password, priority) =>
            wifiCmd("add", t(`${K}.addLabel`, { ssid }), { ssid, password, priority })}
        />
      )}

      {status?.auto && (
        <AutoSwitchCard
          t={t}
          auto={status.auto}
          canEdit={canEdit}
          busy={busy === "wifi-auto-"}
          onSave={(changes) => wifiCmd("auto", t(`${K}.auto.label`), changes)}
        />
      )}

      <KioskCard
        t={t}
        kiosk={kiosk}
        canEdit={canEdit}
        busy={busy}
        onSend={(key, label, body) => send(key, label, kioskCmd({ lockerId, ...body }).unwrap())}
      />

      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("button.cancel")}</AlertDialogCancel>
            {/* Không dùng AlertDialogAction: nó tự đóng trước khi lệnh xong */}
            <button
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              disabled={!!busy}
              onClick={async () => {
                await confirm?.onConfirm();
                setConfirm(null);
              }}
            >
              {t("button.confirm")}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function WifiCurrentCard({
  t, liveOk, liveMessage, loading, current, reportedAt, status, refreshing, onRefresh,
}: {
  t: TFunction;
  liveOk: boolean;
  liveMessage: string | null;
  loading: boolean;
  current: WifiCurrent | undefined;
  reportedAt: string | null;
  status: WifiStatus | undefined;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const last = status?.lastSwitch;
  return (
    <section className="rounded-xl border border-border p-4" data-tour="cab-net-wifi">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {current?.connected ? <Wifi className="h-5 w-5 text-primary" /> : <WifiOff className="h-5 w-5 text-rose-600" />}
          {t(`${K}.title`)}
        </h2>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${liveOk ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
            {loading ? t(`${K}.checking`) : liveOk ? t(`${K}.liveOk`) : t(`${K}.liveDown`)}
          </span>
          <button onClick={onRefresh} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent">
            <RotateCcw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> {t("button.refresh")}
          </button>
        </div>
      </div>

      {liveMessage && <p className="mb-3 text-sm text-rose-700">{liveMessage}</p>}
      {reportedAt && current && (
        <p className="mb-3 text-xs text-muted-foreground">{t(`${K}.fromHeartbeat`, { time: formatDateTime(reportedAt) })}</p>
      )}

      {current ? (
        current.connected ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">{t(`${K}.ssid`)}</div>
              <div className="text-lg font-semibold">{current.ssid || current.connection}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t(`${K}.signal.title`)}</div>
              <SignalBar signal={current.signal} />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t(`${K}.band`)}</div>
              <div className="text-sm">
                {[current.band, current.channel != null ? t(`${K}.channel`, { n: current.channel }) : null].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">IP</div>
              <div className="font-mono text-sm">{current.ip || "—"}</div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-rose-700">{t(`${K}.disconnected`)}</p>
        )
      ) : (
        !loading && <p className="text-sm text-muted-foreground">{t(`${K}.noData`)}</p>
      )}

      {last && (
        <p className={`mt-3 text-xs ${last.ok ? "text-muted-foreground" : "text-rose-700"}`}>
          {t(`${K}.lastSwitch`, {
            from: last.previous, to: last.target,
            by: t(`${K}.trigger.${last.trigger ?? "manual"}`),
            time: last.at ? formatDateTime(last.at) : "—",
          })}{" "}
          {last.ok ? t(`${K}.lastSwitchOk`) : last.reverted ? t(`${K}.lastSwitchReverted`, { error: last.error ?? "" })
            : t(`${K}.lastSwitchFailed`, { error: last.error ?? "" })}
        </p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{t(`${K}.switchNote`)}</p>
    </section>
  );
}

function SavedNetworks({
  t, status, visible, canEdit, busy, onSwitch, onDelete, onPriority,
}: {
  t: TFunction;
  status: WifiStatus;
  visible: WifiStatus["visible"];
  canEdit: boolean;
  busy: string | null;
  onSwitch: (name: string) => void;
  onDelete: (name: string) => void;
  onPriority: (name: string, priority: number) => void;
}) {
  const signalOf = useMemo(() => new Map(visible.map((v) => [v.ssid, v.signal])), [visible]);
  const [priorities, setPriorities] = useState<Record<string, string>>({});
  return (
    <section className="rounded-xl border border-border p-4" data-tour="cab-net-saved">
      <h2 className="mb-1 text-base font-semibold">{t(`${K}.savedTitle`)}</h2>
      <p className="mb-3 text-xs text-muted-foreground">{t(`${K}.savedHelp`)}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3">{t(`${K}.ssid`)}</th>
              <th className="py-2 pr-3">{t(`${K}.signal.title`)}</th>
              <th className="py-2 pr-3">{t(`${K}.priority`)}</th>
              <th className="py-2 pr-3 text-right">{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {status.saved.map((n) => {
              const signal = n.active ? status.current.signal : signalOf.get(n.ssid);
              const draft = priorities[n.name] ?? String(n.priority);
              return (
                <tr key={n.name} className="border-b border-border/60">
                  <td className="py-2 pr-3">
                    <div className="font-medium">{n.ssid}</div>
                    <div className="text-xs text-muted-foreground">
                      {n.name !== n.ssid && <span className="mr-2">{n.name}</span>}
                      {n.active && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{t(`${K}.inUse`)}</span>}
                      {!n.autoconnect && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5">{t(`${K}.noAutoconnect`)}</span>}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {signal != null ? <SignalBar signal={signal} /> : <span className="text-xs text-muted-foreground">{t(`${K}.notVisible`)}</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-1">
                      <input
                        type="number" min={-999} max={999} disabled={!canEdit}
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-sm"
                        value={draft}
                        onChange={(e) => setPriorities((p) => ({ ...p, [n.name]: e.target.value }))}
                      />
                      {canEdit && draft !== String(n.priority) && (
                        <button
                          title={t("button.save")}
                          disabled={!!busy || !Number.isInteger(Number(draft))}
                          onClick={() => onPriority(n.name, Number(draft))}
                          className="rounded-md border border-border p-1.5 hover:bg-accent disabled:opacity-50"
                        >
                          <Save className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-2 text-right">
                    {canEdit && (
                      <div className="inline-flex gap-2">
                        <button
                          disabled={n.active || !!busy}
                          onClick={() => onSwitch(n.name)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:border-primary hover:bg-accent disabled:opacity-40"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" /> {t(`${K}.switch`)}
                        </button>
                        <button
                          disabled={n.active || !!busy}
                          onClick={() => onDelete(n.name)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> {t("button.delete")}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {status.saved.length === 0 && (
              <tr><td colSpan={4} className="py-3 text-sm text-muted-foreground">{t(`${K}.noSaved`)}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function NearbyNetworks({
  t, visible, saved, canEdit, busy, onScan, onAdd,
}: {
  t: TFunction;
  visible: WifiStatus["visible"];
  saved: WifiStatus["saved"];
  canEdit: boolean;
  busy: string | null;
  onScan: () => void;
  onAdd: (ssid: string, password: string, priority: number) => Promise<unknown>;
}) {
  const savedSsids = useMemo(() => new Set(saved.map((s) => s.ssid)), [saved]);
  const [form, setForm] = useState<{ ssid: string; password: string; priority: string } | null>(null);
  const passwordOk = !form?.password || (form.password.length >= 8 && form.password.length <= 63);
  const priorityOk = form != null && Number.isInteger(Number(form.priority)) && Math.abs(Number(form.priority)) <= 999;
  return (
    <section className="rounded-xl border border-border p-4" data-tour="cab-net-nearby">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{t(`${K}.nearbyTitle`)}</h2>
          <p className="text-xs text-muted-foreground">{t(`${K}.nearbyHelp`)}</p>
        </div>
        <div className="flex gap-2">
          {canEdit && (
            <button
              onClick={() => setForm({ ssid: "", password: "", priority: "10" })}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent"
            >
              {t(`${K}.addHidden`)}
            </button>
          )}
          <button
            onClick={onScan}
            disabled={!canEdit || !!busy}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            <ScanSearch className={`h-4 w-4 ${busy === "wifi-scan-" ? "animate-pulse" : ""}`} /> {t(`${K}.scan`)}
          </button>
        </div>
      </div>

      {form && (
        <div className="mb-4 grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 sm:grid-cols-4">
          <label className="text-xs">
            {t(`${K}.ssid`)}
            <input
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              value={form.ssid}
              onChange={(e) => setForm({ ...form, ssid: e.target.value })}
            />
          </label>
          <label className="text-xs">
            {t(`${K}.password`)}
            <input
              type="password" autoComplete="new-password"
              className={`mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm ${passwordOk ? "border-border" : "border-rose-500"}`}
              placeholder={t(`${K}.passwordPlaceholder`)}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </label>
          <label className="text-xs">
            {t(`${K}.priority`)}
            <input
              type="number" min={-999} max={999}
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            />
          </label>
          <div className="flex items-end gap-2">
            <button
              disabled={!form.ssid.trim() || !passwordOk || !priorityOk || !!busy}
              onClick={async () => {
                await onAdd(form.ssid.trim(), form.password, Number(form.priority));
                setForm(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
            >
              <Save className="h-4 w-4" /> {t("button.save")}
            </button>
            <button onClick={() => setForm(null)} className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent">
              {t("button.cancel")}
            </button>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-4">{t(`${K}.addHelp`)}</p>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((v) => (
          <div key={v.ssid} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{v.ssid}</div>
              <SignalBar signal={v.signal} />
              <div className="text-[11px] text-muted-foreground">
                {[v.band, v.security || t(`${K}.open`)].filter(Boolean).join(" · ")}
              </div>
            </div>
            {v.inUse ? (
              <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">{t(`${K}.inUse`)}</span>
            ) : savedSsids.has(v.ssid) ? (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{t(`${K}.saved`)}</span>
            ) : canEdit ? (
              <button
                onClick={() => setForm({ ssid: v.ssid, password: "", priority: "10" })}
                className="shrink-0 rounded-md border border-border px-2 py-1 text-xs hover:border-primary hover:bg-accent"
              >
                {t(`${K}.saveNetwork`)}
              </button>
            ) : null}
          </div>
        ))}
        {visible.length === 0 && <p className="text-sm text-muted-foreground">{t(`${K}.noVisible`)}</p>}
      </div>
    </section>
  );
}

function AutoSwitchCard({
  t, auto, canEdit, busy, onSave,
}: {
  t: TFunction;
  auto: NonNullable<WifiStatus["auto"]>;
  canEdit: boolean;
  busy: boolean;
  onSave: (changes: Record<string, unknown>) => Promise<unknown>;
}) {
  const [margin, setMargin] = useState(String(auto.marginPercent));
  const [minSignal, setMinSignal] = useState(String(auto.minSignal));
  const [interval, setIntervalS] = useState(String(auto.intervalSeconds));
  useEffect(() => {
    setMargin(String(auto.marginPercent));
    setMinSignal(String(auto.minSignal));
    setIntervalS(String(auto.intervalSeconds));
  }, [auto.marginPercent, auto.minSignal, auto.intervalSeconds]);
  const changed = margin !== String(auto.marginPercent) || minSignal !== String(auto.minSignal)
    || interval !== String(auto.intervalSeconds);
  const inRange = (v: string, lo: number, hi: number) => Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi;
  const valid = inRange(margin, 5, 60) && inRange(minSignal, 20, 95) && inRange(interval, 30, 900);
  const fields: { label: string; value: string; set: (v: string) => void; lo: number; hi: number }[] = [
    { label: t(`${K}.auto.margin`), value: margin, set: setMargin, lo: 5, hi: 60 },
    { label: t(`${K}.auto.minSignal`), value: minSignal, set: setMinSignal, lo: 20, hi: 95 },
    { label: t(`${K}.auto.interval`), value: interval, set: setIntervalS, lo: 30, hi: 900 },
  ];
  return (
    <section className="rounded-xl border border-border p-4" data-tour="cab-net-auto">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t(`${K}.auto.title`)}</h2>
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={auto.enabled}
            disabled={!canEdit || busy}
            onCheckedChange={(enabled) => onSave({ enabled })}
          />
          {auto.enabled ? t(`${K}.auto.on`) : t(`${K}.auto.off`)}
        </label>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        {t(`${K}.auto.help`, { rounds: auto.confirmRounds, cooldown: Math.round(auto.cooldownSeconds / 60) })}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {fields.map((f) => (
          <label key={f.label} className="text-xs">
            {f.label}
            <input
              type="number" min={f.lo} max={f.hi} disabled={!canEdit}
              className={`mt-1 block w-28 rounded-md border bg-background px-2 py-1.5 text-sm ${inRange(f.value, f.lo, f.hi) ? "border-border" : "border-rose-500"}`}
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
            />
          </label>
        ))}
        {canEdit && changed && (
          <button
            disabled={!valid || busy}
            onClick={() => onSave({ marginPercent: Number(margin), minSignal: Number(minSignal), intervalSeconds: Number(interval) })}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {t("button.save")}
          </button>
        )}
      </div>
      {auto.lastDecision && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t(`${K}.auto.lastCheck`, { time: auto.lastCheckAt ? formatDateTime(auto.lastCheckAt) : "—" })} {auto.lastDecision}
        </p>
      )}
    </section>
  );
}

const MODES: { mode: KioskMode; icon: typeof Monitor }[] = [
  { mode: "customer", icon: Monitor },
  { mode: "status", icon: Wifi },
  { mode: "maintenance", icon: Wrench },
];

function KioskCard({
  t, kiosk, canEdit, busy, onSend,
}: {
  t: TFunction;
  kiosk: KioskState | undefined;
  canEdit: boolean;
  busy: string | null;
  onSend: (key: string, label: string, body: { mode?: KioskMode; message?: string; action?: "reload" | "home" | "lang"; lang?: "vi" | "en" }) => Promise<unknown>;
}) {
  const [mode, setMode] = useState<KioskMode>(kiosk?.mode ?? "customer");
  const [message, setMessage] = useState(kiosk?.message ?? "");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty && kiosk) {
      setMode(kiosk.mode);
      setMessage(kiosk.message ?? "");
    }
  }, [kiosk, dirty]);

  const showingLabel = kiosk?.showing ? t(`${KK}.modes.${kiosk.showing}`) : "—";
  return (
    <section className="rounded-xl border border-border p-4" data-tour="cab-net-kiosk">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Monitor className="h-5 w-5 text-primary" /> {t(`${KK}.title`)}</h2>
        {kiosk && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${kiosk.kioskOnline ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
            {kiosk.kioskOnline
              ? t(`${KK}.online`, { screen: showingLabel })
              : kiosk.kioskSeenSecondsAgo != null
                ? t(`${KK}.offlineSince`, { n: kiosk.kioskSeenSecondsAgo })
                : t(`${KK}.neverSeen`)}
          </span>
        )}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{kiosk ? t(`${KK}.help`) : t(`${KK}.unsupported`)}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        {MODES.map(({ mode: m, icon: Icon }) => (
          <button
            key={m}
            disabled={!canEdit || !kiosk}
            onClick={() => { setMode(m); setDirty(true); }}
            className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-sm disabled:opacity-60 ${mode === m ? "border-primary bg-primary/5" : "border-border hover:bg-accent"}`}
          >
            <span className="flex items-center gap-2 font-medium"><Icon className="h-4 w-4" /> {t(`${KK}.modes.${m}`)}</span>
            <span className="text-xs text-muted-foreground">{t(`${KK}.modeHelp.${m}`)}</span>
            {kiosk?.mode === m && <span className="text-[11px] text-emerald-700">{t(`${KK}.current`)}</span>}
          </button>
        ))}
      </div>

      {mode === "maintenance" && (
        <label className="mt-3 block text-xs">
          {t(`${KK}.message`)}
          <textarea
            maxLength={200} rows={2} disabled={!canEdit}
            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
            placeholder={t(`${KK}.messagePlaceholder`)}
            value={message}
            onChange={(e) => { setMessage(e.target.value); setDirty(true); }}
          />
        </label>
      )}

      {canEdit && kiosk && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            disabled={!dirty || !!busy}
            onClick={async () => {
              await onSend("kiosk-mode", t(`${KK}.applyLabel`), { mode, message: mode === "maintenance" ? message : "" });
              setDirty(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {t(`${KK}.apply`)}
          </button>
          <span className="mx-1 h-6 w-px bg-border" />
          <button
            disabled={!!busy}
            onClick={() => onSend("kiosk-home", t(`${KK}.home`), { action: "home" })}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            <Home className="h-4 w-4" /> {t(`${KK}.home`)}
          </button>
          <button
            disabled={!!busy}
            onClick={() => onSend("kiosk-reload", t(`${KK}.reload`), { action: "reload" })}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> {t(`${KK}.reload`)}
          </button>
          {(["vi", "en"] as const).map((lang) => (
            <button
              key={lang}
              disabled={!!busy}
              onClick={() => onSend(`kiosk-lang-${lang}`, t(`${KK}.langLabel`, { lang: lang.toUpperCase() }), { action: "lang", lang })}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
            >
              <Globe className="h-4 w-4" /> {lang.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

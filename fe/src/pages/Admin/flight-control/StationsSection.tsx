import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { OctagonPause, PlayCircle, RefreshCw } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { formatDateTime } from "~/lib/datetime";
import {
  useGetFlightBlockSummaryByStationQuery,
  useGetFlightStationsQuery,
  useResumeStationMutation,
  useSuspendStationMutation,
} from "~/stores/apis/admin/droneFlightControl";
import type { DroneLockerWeather } from "~/stores/apis/admin/droneOrders";
import { WeatherSummary } from "../drone-orders/WeatherPanels";
import { getApiErrorMessage } from "../settings/setting-utils";
import { ReasonConfirmDialog } from "~/components/shared/data-table";
import { UserName } from "~/components/shared/UserName";
import { SUSPENSION_REASONS, reasonLabel, vietnamInputToUtc } from "./labels";

// Trạm bị dừng / mở lại (admin khác, KTV drone, hay máy chủ tự dừng vì thời tiết) phải hiện sớm ⇒ làm mới mỗi phút.
// Dự báo thời tiết máy chủ đã nhớ 5 phút nên hỏi dày hơn không tốn thêm lượt gọi dịch vụ thời tiết.
const REFRESH_MS = 60 * 1000;

function stationName(station: DroneLockerWeather): string {
  return station.name ?? station.code ?? `#${station.lockerId}`;
}

/** Thời tiết và lệnh dừng bay của từng trạm (tủ có bãi đáp). */
export function StationsSection({
  stations,
  onShowBlocks,
}: {
  stations: ReturnType<typeof useGetFlightStationsQuery>;
  /** Bấm số lần chặn bay của một trạm. */
  onShowBlocks: (lockerId: number) => void;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isFetching, isError, refetch } = stations;
  const [resumeStation, { isLoading: resuming }] = useResumeStationMutation();
  const [target, setTarget] = useState<DroneLockerWeather | null>(null);
  // Mở lại trạm cho drone bay tiếp ⇒ hỏi lại như khi dừng, kèm ghi chú (không bắt buộc).
  const [resumeTarget, setResumeTarget] = useState<DroneLockerWeather | null>(null);
  const { data: blockCounts } = useGetFlightBlockSummaryByStationQuery(24, { pollingInterval: REFRESH_MS });
  // Trạm không bay được (trời xấu hoặc đang dừng) lên đầu để admin thấy ngay.
  const grounded = (station: DroneLockerWeather) => Boolean(station.suspension) || station.weather?.safe === false;
  const list = [...(data?.data ?? [])].sort((a, b) => Number(grounded(b)) - Number(grounded(a)));

  const resume = async (station: DroneLockerWeather, note: string) => {
    try {
      await resumeStation({ lockerId: station.lockerId, note: note || undefined }).unwrap();
      setResumeTarget(null);
      toast.success(t("admin.flightControl.stations.resumed", { name: stationName(station) }));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t("admin.flightControl.stations.actionFailed")));
    }
  };

  return (
    <Card data-tour="flight-stations">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-base">{t("admin.flightControl.stations.title")}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("admin.flightControl.stations.description")}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-36 w-full" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-red-700">{t("admin.flightControl.stations.loadFailed")}</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.droneOrders.weather.noLockers")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((station, index) => (
              <div key={station.lockerId} className="flex flex-col gap-2 rounded-lg border p-3">
                <WeatherSummary weather={station.weather} title={stationName(station)} suspension={station.suspension} />
                {station.suspension ? (
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {station.suspension.note ? <p>“{station.suspension.note}”</p> : null}
                    {station.suspension.suspendedByUserId == null && station.suspension.reason === "WEATHER" ? (
                      <p className="font-medium text-amber-800">{t("admin.flightControl.stations.autoStop")}</p>
                    ) : null}
                    {station.suspension.suspendedByUserId != null && station.suspension.suspendedByUserId > 0 ? (
                      <p>
                        {t("admin.flightControl.stations.suspendedBy")}{" "}
                        <UserName id={station.suspension.suspendedByUserId} />
                      </p>
                    ) : null}
                    <p>
                      {t("admin.flightControl.stations.since", {
                        time: formatDateTime(station.suspension.suspendedAt),
                      })}
                      {station.suspension.resumeAt
                        ? ` · ${t("admin.flightControl.stations.until", {
                            time: formatDateTime(station.suspension.resumeAt),
                          })}`
                        : ` · ${t("admin.flightControl.stations.untilManual")}`}
                    </p>
                  </div>
                ) : null}
                {blockCounts?.data?.[String(station.lockerId)] ? (
                  <button
                    type="button"
                    className="w-fit text-left text-xs text-muted-foreground hover:text-foreground hover:underline"
                    onClick={() => onShowBlocks(station.lockerId)}
                  >
                    {t("admin.flightControl.stations.blocks24h", { count: blockCounts.data[String(station.lockerId)] })}
                  </button>
                ) : null}
                <div className="mt-auto flex justify-end" data-tour={index === 0 ? "flight-station-first-action" : undefined}>
                  {station.suspension ? (
                    <Button size="sm" variant="outline" onClick={() => setResumeTarget(station)} disabled={resuming}>
                      <PlayCircle className="h-4 w-4" />
                      {t("admin.flightControl.stations.resume")}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-amber-500/40 text-amber-800 hover:bg-amber-500/10"
                      onClick={() => setTarget(station)}
                    >
                      <OctagonPause className="h-4 w-4" />
                      {t("admin.flightControl.stations.suspend")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <SuspendStationDialog station={target} onClose={() => setTarget(null)} />
      <ReasonConfirmDialog
        open={resumeTarget !== null}
        onOpenChange={(open) => !open && setResumeTarget(null)}
        title={t("admin.flightControl.resumeDialog.title", { name: resumeTarget ? stationName(resumeTarget) : "" })}
        description={
          <>
            <p>{t("admin.flightControl.resumeDialog.description")}</p>
            {resumeTarget?.weather?.safe === false && (
              <p className="font-medium text-amber-700">{t("admin.flightControl.resumeDialog.unsafeWeather")}</p>
            )}
          </>
        }
        reasonLabel={t("admin.flightControl.resumeDialog.noteLabel")}
        placeholder={t("admin.flightControl.resumeDialog.notePlaceholder")}
        actionLabel={t("admin.flightControl.stations.resume")}
        loading={resuming}
        onConfirm={(note) => resumeTarget && void resume(resumeTarget, note)}
      />
    </Card>
  );
}

function SuspendStationDialog({ station, onClose }: { station: DroneLockerWeather | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [suspendStation, { isLoading }] = useSuspendStationMutation();
  const [reason, setReason] = useState<string>("WEATHER");
  const [note, setNote] = useState("");
  const [resumeAt, setResumeAt] = useState("");

  const close = () => {
    setReason("WEATHER");
    setNote("");
    setResumeAt("");
    onClose();
  };

  const submit = async () => {
    if (!station) return;
    try {
      await suspendStation({
        lockerId: station.lockerId,
        reason,
        note: note.trim() || null,
        resumeAt: vietnamInputToUtc(resumeAt),
      }).unwrap();
      toast.success(t("admin.flightControl.stations.suspended", { name: stationName(station) }));
      close();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t("admin.flightControl.stations.actionFailed")));
    }
  };

  return (
    <Dialog open={station != null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("admin.flightControl.suspendDialog.title", { name: station ? stationName(station) : "" })}
          </DialogTitle>
          <DialogDescription>{t("admin.flightControl.suspendDialog.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("admin.flightControl.suspendDialog.reason")}</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUSPENSION_REASONS.map((code) => (
                  <SelectItem key={code} value={code}>
                    {reasonLabel(code)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="suspend-note">{t("admin.flightControl.suspendDialog.note")}</Label>
            <Textarea
              id="suspend-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("admin.flightControl.suspendDialog.notePlaceholder")}
            />
            <p className="text-xs text-muted-foreground">{t("admin.flightControl.suspendDialog.noteHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="suspend-resume">{t("admin.flightControl.suspendDialog.resumeAt")}</Label>
            <Input
              id="suspend-resume"
              type="datetime-local"
              value={resumeAt}
              onChange={(e) => setResumeAt(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("admin.flightControl.suspendDialog.resumeHint")}</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={isLoading}>
            {t("common.cancel")}
          </Button>
          <Button className="bg-amber-600 text-white hover:bg-amber-700" onClick={submit} disabled={isLoading}>
            <OctagonPause className="h-4 w-4" />
            {t("admin.flightControl.suspendDialog.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { REFRESH_MS as STATIONS_REFRESH_MS };

import { Activity, AlertTriangle, BatteryCharging, Compass, Cpu, Gauge, MapPin, Radio, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "~/components/ui/card";
import type { DroneFlightLogDetail, DroneFlightLogTrackPoint } from "~/stores/apis/admin/droneFlightLogs";
import { endReasonLabel, eventTypeLabel, num, sessionSource } from "./format";

interface Props {
  current: DroneFlightLogTrackPoint;
  detail: DroneFlightLogDetail;
}

const fmtVec3 = (x?: number | null, y?: number | null, z?: number | null, digits = 2) => {
  if (x == null && y == null && z == null) return "—";
  const f = (v?: number | null) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(digits));
  return `${f(x)} / ${f(y)} / ${f(z)}`;
};

const fmtArr = (vals?: number[] | null, suffix = "") => {
  if (!vals || vals.length === 0) return "—";
  return vals.map((v) => `${v}${suffix}`).join(" · ");
};

const fixLabel = (fix?: number | null) => {
  if (fix == null) return "—";
  if (fix >= 5) return "RTK";
  if (fix === 4) return "DGPS";
  if (fix === 3) return "3D Fix";
  if (fix === 2) return "2D Fix";
  return `No Fix (${fix})`;
};

export function TelemetryGroupsPanel({ current, detail }: Props) {
  const { t } = useTranslation();
  const flight = detail.flight;
  const srcKind = current.dataSource === "DEMO" ? "DEMO" : sessionSource(flight.sessionId);
  const isDemo = srcKind === "DEMO";
  const isLiveTelemetry = srcKind === "LIVE_TELEMETRY";
  const anomalyEvent =
    detail.events.find((e) => e.severity === "CRITICAL") ??
    detail.events.find((e) => e.severity === "WARNING") ??
    null;

  const groups = [
    {
      key: "gps",
      icon: MapPin,
      title: t("admin.flightLogs.detail.groups.gps"),
      rows: [
        { label: t("admin.flightLogs.detail.fields.coords"), value: `${current.lat.toFixed(6)}, ${current.lng.toFixed(6)}` },
        { label: t("admin.flightLogs.detail.alt"), value: num(current.altM, 1, " m") },
        {
          label: t("admin.flightLogs.detail.fields.satellites"),
          value: current.satellites != null ? `${current.satellites} · ${fixLabel(current.gpsFixType)}` : fixLabel(current.gpsFixType),
        },
        { label: t("admin.flightLogs.detail.fields.hdop"), value: num(current.gpsHdop, 2) },
      ],
    },
    {
      key: "speed",
      icon: Gauge,
      title: t("admin.flightLogs.detail.groups.speed"),
      rows: [
        { label: t("admin.flightLogs.detail.fields.groundSpeed"), value: num(current.speedMs, 1, " m/s") },
        { label: t("admin.flightLogs.detail.fields.airspeed"), value: num(current.airspeedMs, 1, " m/s") },
        { label: t("admin.flightLogs.detail.fields.climb"), value: num(current.climbMs, 1, " m/s") },
      ],
    },
    {
      key: "orientation",
      icon: Compass,
      title: t("admin.flightLogs.detail.groups.orientation"),
      rows: [
        { label: t("admin.flightLogs.detail.heading"), value: num(current.headingDeg, 0, "°") },
        {
          label: t("admin.flightLogs.detail.fields.rollPitch"),
          value: `${num(current.rollDeg, 1, "°")} / ${num(current.pitchDeg, 1, "°")}`,
        },
        { label: t("admin.flightLogs.detail.maxTilt"), value: num(flight.maxTiltDeg, 0, "°") },
      ],
    },
    {
      key: "motors",
      icon: Cpu,
      title: t("admin.flightLogs.detail.groups.motors"),
      rows: [
        { label: t("admin.flightLogs.detail.fields.motorPwm"), value: fmtArr(current.motorPwms) },
        { label: t("admin.flightLogs.detail.fields.motorRpm"), value: fmtArr(current.motorRpms) },
        {
          label: t("admin.flightLogs.detail.fields.escTemp"),
          value:
            current.escTempC != null || current.escStatus
              ? `${num(current.escTempC, 1, "°C")} · ${current.escStatus ?? "OK"}`
              : "—",
        },
      ],
    },
    {
      key: "battery",
      icon: BatteryCharging,
      title: t("admin.flightLogs.detail.groups.battery"),
      rows: [
        { label: t("admin.flightLogs.detail.batteryNow"), value: current.battery != null ? `${current.battery}%` : "—" },
        {
          label: t("admin.flightLogs.detail.fields.voltageCurrent"),
          value: `${num(current.voltageV, 2, " V")} / ${num(current.currentA, 1, " A")}`,
        },
        { label: t("admin.flightLogs.detail.voltageMin"), value: num(detail.voltageMinV, 2, " V") },
      ],
    },
    {
      key: "control",
      icon: Radio,
      title: t("admin.flightLogs.detail.groups.control"),
      rows: [
        { label: t("admin.flightLogs.detail.fields.rcChans"), value: fmtArr(current.rcChannels) },
        { label: t("admin.flightLogs.detail.fields.rcRssi"), value: current.rcRssi != null ? `${current.rcRssi}%` : "—" },
        { label: t("admin.flightLogs.detail.mode"), value: current.mode ?? "—" },
      ],
    },
    {
      key: "sensors",
      icon: Activity,
      title: t("admin.flightLogs.detail.groups.sensors"),
      rows: [
        { label: t("admin.flightLogs.detail.fields.gyro"), value: fmtVec3(current.gyroX, current.gyroY, current.gyroZ, 3) },
        { label: t("admin.flightLogs.detail.fields.accel"), value: fmtVec3(current.accelX, current.accelY, current.accelZ, 2) },
        {
          label: t("admin.flightLogs.detail.fields.baro"),
          value: `${num(current.pressureHpa, 1, " hPa")} · ${num(current.baroTempC, 1, "°C")}`,
        },
      ],
    },
    {
      key: "status",
      icon: ShieldCheck,
      title: t("admin.flightLogs.detail.groups.status"),
      rows: [
        {
          label: t("admin.flightLogs.detail.fields.armState"),
          value: current.armed == null ? "—" : current.armed ? "ARMED" : "DISARMED",
        },
        {
          label: t("admin.flightLogs.detail.landed"),
          value: current.landed ? t(`admin.flightLogs.landed.${current.landed}`, { defaultValue: current.landed }) : "—",
        },
        {
          label: t("admin.flightLogs.detail.fields.source"),
          value: isDemo
            ? t("admin.flightLogs.source.demo")
            : isLiveTelemetry
              ? `${t("admin.flightLogs.source.liveTelemetry")} (${flight.droneCode})`
              : `${t("admin.flightLogs.source.real")} (${flight.droneCode})`,
        },
      ],
    },
    {
      key: "incident",
      icon: AlertTriangle,
      title: t("admin.flightLogs.detail.groups.incident"),
      rows: [
        { label: t("admin.flightLogs.table.endReason"), value: endReasonLabel(flight.endReason) },
        {
          label: t("admin.flightLogs.detail.fields.alerts"),
          value: `${flight.warningCount} / ${flight.criticalCount}`,
        },
        {
          label: t("admin.flightLogs.detail.fields.latestIncident"),
          value: anomalyEvent ? `${eventTypeLabel(anomalyEvent.type)}: ${anomalyEvent.message ?? ""}` : "—",
        },
      ],
    },
  ];

  return (
    <section className="space-y-3" data-tour="blackbox-detail-telemetry">
      <div>
        <h3 className="text-sm font-semibold">{t("admin.flightLogs.detail.telemetryTitle")}</h3>
        <p className="text-xs text-muted-foreground">{t("admin.flightLogs.detail.telemetryHint")}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => {
          const Icon = group.icon;
          return (
            <Card key={group.key}>
              <CardContent className="space-y-2.5 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Icon className="h-3.5 w-3.5 text-primary" />
                  <span>{group.title}</span>
                </div>
                <dl className="space-y-1.5 text-xs">
                  {group.rows.map((row) => (
                    <div key={row.label} className="flex items-baseline justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
                      <dd className="truncate text-right font-mono tabular-nums text-foreground" title={String(row.value)}>
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

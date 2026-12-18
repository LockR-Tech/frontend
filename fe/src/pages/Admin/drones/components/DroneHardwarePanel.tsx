import { useEffect, useMemo, useState } from "react";
import {
  Cpu,
  RadioTower,
  Camera,
  Compass,
  BatteryCharging,
  Unplug,
  RefreshCw,
  Maximize2,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Plus,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Trans, useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Input } from "~/components/ui/input";
import { formatDateTime } from "~/lib/datetime";
import { Coordinates } from "~/components/shared/Coordinates";
import {
  type DroneHardwareCameraResponse,
  useGetDroneDeviceQuery,
  useGetDroneDevicesQuery,
  useGetDroneHardwareCameraQuery,
  useAssignDroneDeviceMutation,
  useUnassignDroneDeviceMutation,
  useRegisterDroneDeviceMutation,
} from "~/stores/apis/admin/drones";
import { useGetGatewaysQuery } from "~/stores/apis/admin/lockerOps";
import { ArucoHeightOverlay, ArucoHeightTile } from "~/components/shared/drone/ArucoHeightIndicator";

const CAMERA_LINK_RENEW_BEFORE_MS = 60_000;

/** Giữ nguyên link ký hiện tại khi poll định kỳ để luồng MJPEG không bị ngắt liên tục; chỉ đổi khi sắp hết hạn hoặc lỗi. */
function useStableCameraUrl(
  camera: DroneHardwareCameraResponse | undefined,
  broken: boolean,
  reloadKey: number
): string | null {
  const [active, setActive] = useState<{ url: string; expiresAt: number | null; reloadKey: number } | null>(null);

  useEffect(() => {
    const next = camera?.integrationAvailable ? camera.streamUrl ?? null : null;
    if (!next) {
      setActive(null);
      return;
    }
    const expiresAt = camera?.streamExpiresAt ? Date.parse(camera.streamExpiresAt) : null;
    setActive((current) => {
      const base = (url: string) => url.split("?")[0];
      const stale =
        !current ||
        broken ||
        current.reloadKey !== reloadKey ||
        base(current.url) !== base(next) ||
        (current.expiresAt !== null && current.expiresAt - Date.now() < CAMERA_LINK_RENEW_BEFORE_MS);
      return stale ? { url: next, expiresAt, reloadKey } : current;
    });
  }, [camera?.integrationAvailable, camera?.streamUrl, camera?.streamExpiresAt, broken, reloadKey]);

  return active?.url ?? null;
}

interface DroneHardwarePanelProps {
  droneId: number;
  droneCode: string;
  onOperationLogged?: () => void;
}

interface EffectiveDroneDevice {
  id?: number;
  droneId?: number;
  droneCode?: string;
  macAddress?: string;
  ipAddress?: string;
  hostname?: string;
  online?: boolean;
  cameraOnline?: boolean;
  cameraStreamUrl?: string;
  cameraStatus?: string;
  firmwareVersion?: string;
  mavlinkStatus?: string;
  flightMode?: string;
  armed?: boolean;
  landedState?: string;
  gpsFixType?: number;
  gpsSatellites?: number;
  batteryPercent?: number;
  voltageV?: number;
  currentA?: number;
  lastSeenAt?: string;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  positionUpdatedAt?: string | null;
  groundSpeedMs?: number | null;
  batteryPercentSource?: string | null;
}

interface DiscoveredPi {
  key: string;
  id?: number;
  ipAddress: string;
  macAddress: string;
  hostname: string;
  online: boolean;
  hardware?: string;
  droneId?: number | null;
  assignedDroneCode?: string | null;
  isAssignedOther?: boolean;
}

export function DroneHardwarePanel({ droneId, droneCode, onOperationLogged }: DroneHardwarePanelProps) {
  const { t } = useTranslation();

  // Xóa sạch bộ nhớ đệm (cache localStorage cũ) theo yêu cầu người dùng
  useEffect(() => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("lockr_drone_binding_")) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }, []);

  // 1. Dữ liệu thiết bị & trạng thái kết nối qua MQTT từ Backend (giống cơ chế GatewayPanel của tủ, không cần cùng Wi-Fi)
  const { data: deviceData, refetch, isFetching } = useGetDroneDeviceQuery(droneId, {
    pollingInterval: 5000,
  });
  const { data: allDevicesData, refetch: refetchAll } = useGetDroneDevicesQuery(undefined, {
    pollingInterval: 6000,
  });
  const { data: gatewaysData, refetch: refetchGateways } = useGetGatewaysQuery(undefined, {
    pollingInterval: 5000,
  });

  const backendDevice = deviceData?.data ?? null;
  const allDevices = useMemo(() => allDevicesData?.data ?? [], [allDevicesData]);
  const gateways = useMemo(() => gatewaysData?.data ?? [], [gatewaysData]);

  // 2. Link stream camera HTTPS đã ký qua Cloudflare Tunnel (order-service) — xem được ở mọi mạng
  const { data: cameraData, refetch: refetchCamera } =
    useGetDroneHardwareCameraQuery(droneCode, {
      skip: !droneCode,
      pollingInterval: 2_000, // độ cao tới mã ArUco gần thời gian thực; link camera giữ ổn định (useStableCameraUrl)
    });
  const cameraMeta = cameraData?.data;

  // 3. Modal gán bộ điều khiển
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedPiKey, setSelectedPiKey] = useState<string>("");
  const [customIp, setCustomIp] = useState<string>("");
  const [deviceIpInput, setDeviceIpInput] = useState<string>("");
  const [discoveredList, setDiscoveredList] = useState<DiscoveredPi[]>([]);

  const [cameraReloadKey, setCameraReloadKey] = useState<number>(Date.now());
  const [cameraFullscreen, setCameraFullscreen] = useState(false);
  const [streamError, setStreamError] = useState(false);

  const [assignDevice, { isLoading: assigning }] = useAssignDroneDeviceMutation();
  const [unassignDevice, { isLoading: unassigning }] = useUnassignDroneDeviceMutation();
  const [registerDevice, { isLoading: registering }] = useRegisterDroneDeviceMutation();

  // Đối chiếu thêm với gateway_devices (MQTT discovery iot/{mac}/discovery/result — giống Pi tủ)
  const matchingGateway = useMemo(() => {
    const mac = backendDevice?.macAddress?.trim().toUpperCase();
    if (!mac) return null;
    return gateways.find((g) => g.macAddress?.trim().toUpperCase() === mac) ?? null;
  }, [backendDevice?.macAddress, gateways]);

  const targetIp = useMemo(() => {
    if (backendDevice?.ipAddress) return backendDevice.ipAddress;
    if (matchingGateway?.ipAddress) return matchingGateway.ipAddress;
    return null;
  }, [backendDevice?.ipAddress, matchingGateway?.ipAddress]);

  // Tự động tổng hợp danh sách các Raspberry Pi hoạt động từ hệ thống
  useEffect(() => {
    if (!assignModalOpen) return;

    const list: DiscoveredPi[] = [];
    const seenMacs = new Set<string>();

    // 1. Thêm từ drone_devices
    allDevices.forEach((d) => {
      if (d.macAddress && !seenMacs.has(d.macAddress)) {
        seenMacs.add(d.macAddress);
        const isAssignedOther = Boolean(d.droneId && d.droneId !== droneId);
        list.push({
          key: `drone-dev-${d.id}`,
          id: d.id,
          macAddress: d.macAddress,
          ipAddress: d.ipAddress || "",
          hostname: d.droneCode ? `Pi Drone (${d.droneCode})` : "Raspberry Pi",
          hardware: "drone",
          online: Boolean(d.online),
          droneId: d.droneId,
          assignedDroneCode: d.droneCode,
          isAssignedOther,
        });
      }
    });

    // 2. Thêm từ gateway_devices (Pi gửi MQTT discovery)
    gateways.forEach((g) => {
      if (g.macAddress) {
        if (seenMacs.has(g.macAddress)) {
          // Bổ sung IP vào mục đã có nếu mục đó chưa có IP
          if (g.ipAddress) {
            const existing = list.find((item) => item.macAddress === g.macAddress);
            if (existing && !existing.ipAddress) {
              existing.ipAddress = g.ipAddress;
            }
          }
          return;
        }

        // Bỏ qua gateway thuộc locker tủ
        if (g.lockerId != null) return;

        seenMacs.add(g.macAddress);
        const assignedDrone = allDevices.find(
          (ad) =>
            (ad.macAddress === g.macAddress || (g.ipAddress && ad.ipAddress === g.ipAddress)) &&
            ad.droneId != null
        );
        const isAssignedOther = Boolean(assignedDrone && assignedDrone.droneId !== droneId);

        list.push({
          key: `gw-${g.id}`,
          macAddress: g.macAddress,
          ipAddress: g.ipAddress || "",
          hostname:
            g.hardware === "drone"
              ? "Drone Companion Pi"
              : g.hardware
              ? `Raspberry Pi (${g.hardware})`
              : "Raspberry Pi",
          hardware: g.hardware,
          online: Boolean(g.online),
          droneId: assignedDrone?.droneId ?? null,
          assignedDroneCode: assignedDrone?.droneCode ?? null,
          isAssignedOther,
        });
      }
    });

    // Sắp xếp danh sách:
    // 1. Chưa bị gán cho drone khác lên đầu
    // 2. Trực tuyến (online) lên đầu
    // 3. Có IP lên đầu
    list.sort((a, b) => {
      if (a.isAssignedOther !== b.isAssignedOther) {
        return a.isAssignedOther ? 1 : -1;
      }
      if (a.online !== b.online) {
        return a.online ? -1 : 1;
      }
      if (Boolean(a.ipAddress) !== Boolean(b.ipAddress)) {
        return a.ipAddress ? -1 : 1;
      }
      return a.hostname.localeCompare(b.hostname);
    });

    setDiscoveredList(list);

    // Tự động chọn Pi phù hợp nếu chưa chọn
    if (!selectedPiKey) {
      const firstAvailable = list.find((p) => !p.isAssignedOther);
      if (firstAvailable) {
        setSelectedPiKey(firstAvailable.key);
        setDeviceIpInput(firstAvailable.ipAddress || "");
      } else if (list.length > 0) {
        setSelectedPiKey(list[0].key);
        setDeviceIpInput(list[0].ipAddress || "");
      } else {
        setSelectedPiKey("custom");
      }
    }
  }, [assignModalOpen, allDevices, gateways, droneId, selectedPiKey]);

  // Khi người dùng chọn Pi khác trong dropdown
  const handleSelectPiChange = (val: string) => {
    setSelectedPiKey(val);
    if (val !== "custom") {
      const match = discoveredList.find((p) => p.key === val);
      if (match?.ipAddress) {
        setDeviceIpInput(match.ipAddress);
      } else {
        setDeviceIpInput("");
      }
    }
  };

  const selectedPi = useMemo(() => {
    if (selectedPiKey === "custom") return null;
    return discoveredList.find((p) => p.key === selectedPiKey) ?? null;
  }, [selectedPiKey, discoveredList]);

  // Đường dẫn camera HTTPS đã ký qua Cloudflare Tunnel (ổn định giữa các lần poll 10s)
  const signedTunnelStreamUrl = useStableCameraUrl(cameraMeta, streamError, cameraReloadKey);

  // Thiết bị tổng hợp để hiển thị trên giao diện (100% qua MQTT Backend giống Pi tủ — không gọi http://<LAN-IP> từ trình duyệt)
  const device: EffectiveDroneDevice | null = useMemo(() => {
    if (!backendDevice) return null;

    const rawOnline = Boolean(
      backendDevice.online || cameraMeta?.piOnline || matchingGateway?.online
    );
    const mergedMavlink = rawOnline
      ? backendDevice.mavlinkStatus || cameraMeta?.mavlinkStatus || "DISCONNECTED"
      : "DISCONNECTED";
    const isPixhawkOk = rawOnline && (mergedMavlink === "connected" || mergedMavlink === "CONNECTED");

    return {
      ...backendDevice,
      ipAddress: backendDevice.ipAddress || matchingGateway?.ipAddress || undefined,
      firmwareVersion: backendDevice.firmwareVersion || matchingGateway?.firmwareVersion || undefined,
      lastSeenAt: backendDevice.lastSeenAt || matchingGateway?.lastSeenAt || undefined,
      online: rawOnline,
      mavlinkStatus: mergedMavlink,
      flightMode: isPixhawkOk ? backendDevice.flightMode : undefined,
      armed: isPixhawkOk ? backendDevice.armed : undefined,
      landedState: isPixhawkOk ? backendDevice.landedState : undefined,
      gpsFixType: isPixhawkOk ? backendDevice.gpsFixType : undefined,
      gpsSatellites: isPixhawkOk ? backendDevice.gpsSatellites : undefined,
      batteryPercent: isPixhawkOk ? backendDevice.batteryPercent ?? undefined : undefined,
      voltageV: isPixhawkOk ? backendDevice.voltageV ?? undefined : undefined,
      currentA: isPixhawkOk ? backendDevice.currentA ?? undefined : undefined,
      // F1-G25 — vị trí cuối cùng giữ cả khi mất kết nối (kèm giờ cập nhật); tốc độ / nguồn pin chỉ khi đang nối Pixhawk.
      groundSpeedMs: isPixhawkOk ? backendDevice.groundSpeedMs ?? undefined : undefined,
      batteryPercentSource: isPixhawkOk ? backendDevice.batteryPercentSource ?? undefined : undefined,
      cameraStreamUrl: signedTunnelStreamUrl || backendDevice.cameraStreamUrl || undefined,
    };
  }, [backendDevice, cameraMeta, matchingGateway, signedTunnelStreamUrl]);

  // Hành động gán bộ điều khiển qua Backend (không ép trình duyệt ping IP nội bộ — hoạt động ở mọi mạng & HTTPS)
  const handleAssign = async () => {
    let chosenIp = "";
    let chosenMac = "";
    let chosenBackendId: number | null = null;

    if (selectedPiKey === "custom") {
      chosenIp = customIp.trim();
      if (!chosenIp) {
        toast.error(t("admin.drones.hardware.toast.ipRequired"));
        return;
      }

      const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
      if (!ipRegex.test(chosenIp) && !chosenIp.includes("localhost") && !chosenIp.includes(".local")) {
        toast.error(t("admin.drones.hardware.toast.ipInvalid"));
        return;
      }

      const conflictIp = allDevices.find(
        (d) => d.ipAddress === chosenIp && d.droneId != null && d.droneId !== droneId
      );
      if (conflictIp) {
        toast.error(
          t("admin.drones.hardware.toast.ipTaken", {
            ip: chosenIp,
            drone: conflictIp.droneCode || `#${conflictIp.droneId}`,
          })
        );
        return;
      }

      chosenMac = `PI-${chosenIp.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
    } else {
      const match = discoveredList.find((p) => p.key === selectedPiKey);
      if (!match) {
        toast.error(t("admin.drones.hardware.toast.selectPi"));
        return;
      }

      if (match.isAssignedOther) {
        toast.error(
          t("admin.drones.hardware.toast.piTaken", {
            drone: match.assignedDroneCode || `#${match.droneId}`,
          })
        );
        return;
      }

      chosenIp = deviceIpInput.trim() || match.ipAddress || "";
      if (chosenIp) {
        const conflictIp = allDevices.find(
          (d) => d.ipAddress === chosenIp && d.droneId != null && d.droneId !== droneId
        );
        if (conflictIp) {
          toast.error(
            t("admin.drones.hardware.toast.ipTaken", {
              ip: chosenIp,
              drone: conflictIp.droneCode || `#${conflictIp.droneId}`,
            })
          );
          return;
        }
      }

      chosenMac = match.macAddress;
      if (typeof match.id === "number") {
        chosenBackendId = match.id;
      }
    }

    try {
      if (chosenBackendId) {
        await assignDevice({ deviceId: chosenBackendId, droneId, ipAddress: chosenIp || undefined }).unwrap();
      } else {
        await registerDevice({
          droneId,
          code: droneCode,
          macAddress: chosenMac || `PI-${droneCode}`,
          ipAddress: chosenIp || undefined,
          cameraStatus: "CONFIGURED",
        }).unwrap();
      }
      toast.success(
        t("admin.drones.hardware.toast.assigned", {
          ip: chosenIp || chosenMac,
          code: droneCode,
        })
      );
      setAssignModalOpen(false);
      refetch();
      refetchAll();
      refetchGateways();
      refetchCamera();
      onOperationLogged?.();
    } catch (err: any) {
      const errorMsg =
        err?.data?.message ||
        err?.data?.error ||
        err?.message ||
        t("admin.drones.hardware.toast.assignFailed");
      toast.error(errorMsg);
    }
  };

  // Hành động gỡ bộ điều khiển
  const handleUnassign = async () => {
    if (device?.id) {
      try {
        await unassignDevice({ deviceId: device.id, droneId }).unwrap();
        toast.success(t("admin.drones.hardware.toast.unassigned", { code: droneCode }));
      } catch (err: any) {
        toast.error(err?.data?.message || t("admin.drones.hardware.toast.unassignFailed"));
      }
    }

    setStreamError(false);
    refetch();
    refetchAll();
    refetchGateways();
    refetchCamera();
    onOperationLogged?.();
  };

  // Chỉ phát luồng HTTPS đã ký qua Cloudflare Tunnel (hoặc HTTP LAN khi trang đang chạy local HTTP).
  const streamUrl = useMemo(() => {
    if (!device) return null;
    if (signedTunnelStreamUrl) {
      return signedTunnelStreamUrl;
    }
    const isHttpPage = typeof window !== "undefined" && window.location.protocol === "http:";
    const fallbackUrl = backendDevice?.cameraStreamUrl;
    if (isHttpPage && fallbackUrl && fallbackUrl.startsWith("http://")) {
      return fallbackUrl;
    }
    if (isHttpPage && device.ipAddress) {
      return `http://${device.ipAddress}:8080/stream.mjpg`;
    }
    return null;
  }, [device, signedTunnelStreamUrl, backendDevice?.cameraStreamUrl]);

  useEffect(() => {
    setStreamError(false);
  }, [streamUrl, cameraReloadKey]);

  return (
    <Card className="border border-border/80 shadow-xs">
      <CardHeader className="border-b border-border/60 bg-muted/20 pb-3" data-tour="drone-hw-header">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200/60 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">
                {t("admin.drones.hardware.title", { code: droneCode })}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("admin.drones.hardware.description")}
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                refetch();
                refetchAll();
                refetchGateways();
                refetchCamera();
                setStreamError(false);
                setCameraReloadKey(Date.now());
              }}
              disabled={isFetching}
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              {t("button.refresh")}
            </Button>
            {device && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 dark:hover:bg-rose-950/30"
                onClick={handleUnassign}
                disabled={unassigning}
              >
                {unassigning ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Unplug className="mr-1.5 h-3.5 w-3.5" />}
                {t("admin.drones.hardware.unassign")}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4">
        {device ? (
          <>
            {/* Hàng 1: Chi tiết 3 cụm thiết bị */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-tour="drone-hw-devices">
              {/* 1. Raspberry Pi Companion */}
              <div className="rounded-xl border bg-card p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                    <Cpu className="h-4 w-4 text-purple-600" />
                    Raspberry Pi (Companion)
                  </div>
                  {device.online ? (
                    <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-400/50 text-[10px] py-0 px-2">
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {t("admin.drones.hardware.online")}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-400/50 text-[10px] py-0 px-2">
                      <Unplug className="mr-1 h-3 w-3" />
                      {t("common.disconnected")}
                    </Badge>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pi.mac")}</span>
                    <span className="font-mono font-medium">{device.macAddress || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pi.ip")}</span>
                    <span className="font-mono font-bold text-primary">{device.ipAddress || targetIp || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pi.os")}</span>
                    <span>{device.firmwareVersion || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pi.updated")}</span>
                    <span>{device.lastSeenAt ? formatDateTime(device.lastSeenAt) : "—"}</span>
                  </div>
                </div>
              </div>

              {/* 2. Pixhawk Autopilot */}
              <div className="rounded-xl border bg-card p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                    <Compass className="h-4 w-4 text-sky-600" />
                    Pixhawk (Autopilot)
                  </div>
                  {!device.online ? (
                    <Badge variant="outline" className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-400/50 text-[10px] py-0 px-2">
                      <Unplug className="mr-1 h-3 w-3" />
                      {t("admin.drones.hardware.pixhawk.signalLost")}
                    </Badge>
                  ) : device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED" ? (
                    <Badge variant="outline" className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-400/50 text-[10px] py-0 px-2">
                      <CheckCircle2 className="mr-1 h-3 w-3 text-sky-600" />
                      MAVLink OK
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-400/50 text-[10px] py-0 px-2">
                      {device.mavlinkStatus || t("admin.drones.hardware.pixhawk.notConnected")}
                    </Badge>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pixhawk.flightMode")}</span>
                    {device.online && (device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED") && device.flightMode ? (
                      <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 font-bold">
                        {device.flightMode}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pixhawk.motors")}</span>
                    {!device.online || (device.mavlinkStatus !== "connected" && device.mavlinkStatus !== "CONNECTED") || device.armed == null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : device.armed ? (
                      <span className="font-semibold text-rose-600">{t("admin.drones.hardware.pixhawk.armed")}</span>
                    ) : (
                      <span className="font-semibold text-emerald-600">{t("admin.drones.hardware.pixhawk.disarmed")}</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.lockers.detail.statusLabel")}</span>
                    {!device.online || (device.mavlinkStatus !== "connected" && device.mavlinkStatus !== "CONNECTED") ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span>
                        {device.landedState === "IN_AIR"
                          ? t("admin.drones.hardware.pixhawk.landed.inAir")
                          : device.landedState === "ON_GROUND"
                          ? t("admin.drones.hardware.pixhawk.landed.onGround")
                          : device.landedState === "TAKEOFF"
                          ? t("admin.drones.missionStatus.launching")
                          : device.landedState === "LANDING"
                          ? t("admin.drones.hardware.pixhawk.landed.landing")
                          : device.landedState || "—"}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pixhawk.gps")}</span>
                    {!device.online || (device.mavlinkStatus !== "connected" && device.mavlinkStatus !== "CONNECTED") ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span>
                        {device.gpsFixType && device.gpsFixType >= 3 ? "3D Fix" : t("admin.drones.hardware.pixhawk.noGpsLock")}{" "}
                        · {t("admin.drones.hardware.pixhawk.satellites", { n: device.gpsSatellites ?? 0 })}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between gap-2" data-tour="drone-hw-position">
                    <span className="text-muted-foreground shrink-0">{t("admin.drones.hardware.pixhawk.position")}</span>
                    {device.lastLatitude != null && device.lastLongitude != null ? (
                      <span className="flex flex-col items-end text-right">
                        <Coordinates lat={device.lastLatitude} lng={device.lastLongitude} marker="drone" />
                        {device.positionUpdatedAt && (
                          <span className="text-[10px] text-muted-foreground">
                            {t("admin.drones.hardware.pixhawk.positionAt", { time: formatDateTime(device.positionUpdatedAt) })}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.pixhawk.speed")}</span>
                    <span>{device.groundSpeedMs != null ? `${Number(device.groundSpeedMs).toFixed(1)} m/s` : "—"}</span>
                  </div>
                </div>
              </div>

              {/* 3. Nguồn & Pin */}
              <div className="rounded-xl border bg-card p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                    <BatteryCharging className="h-4 w-4 text-emerald-600" />
                    {t("admin.drones.hardware.power.title")}
                  </div>
                  {device.online && (device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED") && device.batteryPercent != null ? (
                    <Badge
                      variant="outline"
                      className={`text-[10px] py-0 px-2 ${
                        (device.batteryPercent ?? 0) < 20
                          ? "bg-rose-500/15 text-rose-700 border-rose-400/50"
                          : (device.batteryPercent ?? 0) < 50
                          ? "bg-amber-500/15 text-amber-700 border-amber-400/50"
                          : "bg-emerald-500/15 text-emerald-700 border-emerald-400/50"
                      }`}
                    >
                      {device.batteryPercentSource === "VOLTAGE_ESTIMATE" ? "≈ " : ""}
                      {device.batteryPercent}%
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[10px] py-0 px-2">
                      —
                    </Badge>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.power.voltage")}</span>
                    <span className="font-semibold">
                      {device.online && (device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED") && device.voltageV != null
                        ? `${device.voltageV} V`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.power.current")}</span>
                    <span>
                      {device.online && (device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED") && device.currentA != null
                        ? `${device.currentA} A`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between" data-tour="drone-hw-battery-source">
                    <span className="text-muted-foreground">{t("admin.drones.hardware.power.source")}</span>
                    <span
                      title={device.batteryPercentSource === "VOLTAGE_ESTIMATE" ? t("admin.drones.hardware.power.estimateHint") : undefined}
                      className={device.batteryPercentSource === "VOLTAGE_ESTIMATE" ? "text-amber-700 dark:text-amber-400 underline decoration-dotted cursor-help" : undefined}
                    >
                      {device.batteryPercentSource === "VOLTAGE_ESTIMATE"
                        ? t("admin.drones.hardware.power.sourceEstimate")
                        : device.batteryPercentSource === "AUTOPILOT"
                        ? t("admin.drones.hardware.power.sourceAutopilot")
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    {device.online && (device.mavlinkStatus === "connected" || device.mavlinkStatus === "CONNECTED") && device.batteryPercent != null ? (
                      <div
                        className={`h-full transition-all duration-300 ${
                          (device.batteryPercent ?? 0) < 20
                            ? "bg-rose-500"
                            : (device.batteryPercent ?? 0) < 50
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.max(3, Math.min(100, device.batteryPercent ?? 0))}%` }}
                      />
                    ) : (
                      <div className="h-full bg-muted-foreground/20" style={{ width: "0%" }} />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Hàng 2: Camera Stream riêng biệt của Drone */}
            <div className="rounded-xl border bg-card overflow-hidden shadow-2xs" data-tour="drone-hw-camera">
              <div className="flex items-center justify-between border-b bg-muted/40 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2 font-medium">
                  <Camera className="h-4 w-4 text-primary" />
                  <span>{t("admin.drones.hardware.camera.title", { code: droneCode })}</span>
                  {device.online && streamUrl && !streamError && (
                    <Badge variant="destructive" className="animate-pulse text-[10px] py-0 px-1.5">
                      ● LIVE
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {streamUrl && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t("admin.drones.hardware.camera.reload")}
                        onClick={() => {
                          setStreamError(false);
                          setCameraReloadKey(Date.now());
                          refetchCamera();
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t("admin.drones.hardware.camera.openNewTab")}
                        onClick={() => window.open(streamUrl, "_blank")}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t("admin.drones.hardware.camera.enlarge")}
                        onClick={() => setCameraFullscreen(!cameraFullscreen)}
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className={`relative bg-slate-950 flex items-center justify-center overflow-hidden transition-all ${cameraFullscreen ? "h-[640px]" : "h-80 md:h-[380px]"}`}>
                {device.online && streamUrl && !streamError ? (
                  <img
                    key={`${streamUrl}-${cameraReloadKey}`}
                    src={streamUrl}
                    alt={`Live stream from ${droneCode}`}
                    className="h-full w-auto max-w-full object-contain"
                    onError={() => {
                      setStreamError(true);
                      refetchCamera();
                    }}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center p-6 text-muted-foreground space-y-2">
                    <Camera className="h-10 w-10 text-muted-foreground/40" />
                    <p className="text-sm font-medium text-slate-300">
                      {t("admin.drones.hardware.camera.notStreaming", { code: droneCode })}
                    </p>
                    <p className="text-xs text-slate-400 max-w-md">
                      {device.online
                        ? t("admin.drones.hardware.camera.serviceOff")
                        : t("admin.drones.hardware.camera.piOffline")}
                    </p>
                    {streamUrl && (
                      <p className="text-[11px] font-mono text-slate-500 break-all max-w-lg">
                        {t("admin.drones.hardware.camera.expectedUrl", { url: streamUrl.split("?")[0] })}
                      </p>
                    )}
                    {device.online && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2 h-7 text-xs"
                        onClick={() => {
                          setStreamError(false);
                          setCameraReloadKey(Date.now());
                          refetchCamera();
                        }}
                      >
                        <RefreshCw className="mr-1.5 h-3 w-3" />
                        {t("admin.drones.hardware.camera.reload")}
                      </Button>
                    )}
                  </div>
                )}
                {cameraMeta && device.online && streamUrl && !streamError && (
                  <ArucoHeightOverlay data={cameraMeta} className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)]" />
                )}
              </div>
              {cameraMeta && (
                <div className="border-t p-2.5 text-xs">
                  <ArucoHeightTile data={cameraMeta} />
                </div>
              )}
            </div>
          </>
        ) : (
          /* Trạng thái chưa gán bộ điều khiển */
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/10 py-5 px-4 text-center space-y-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-50 text-purple-600 dark:bg-purple-950/40">
              <Cpu className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-foreground">{t("admin.drones.hardware.empty.title", { code: droneCode })}</p>
              <p className="text-[11px] text-muted-foreground max-w-md">
                {t("admin.drones.hardware.empty.hint")}
              </p>
            </div>
            <Button
              size="sm"
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium px-4 mt-1"
              onClick={() => setAssignModalOpen(true)}
              data-tour="drone-hw-assign"
            >
              <RadioTower className="mr-1.5 h-3.5 w-3.5" />
              {t("admin.drones.hardware.assign.title")}
            </Button>
          </div>
        )}
      </CardContent>

      {/* Modal gán bộ điều khiển */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-[520px] p-5 gap-4">
          <DialogHeader className="space-y-1.5 text-left">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20 shrink-0">
                <RadioTower className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold flex items-center gap-2">
                  {t("admin.drones.hardware.assign.title")}
                  <Badge variant="secondary" className="font-mono text-[11px] font-semibold text-primary bg-primary/10 border-primary/20">
                    {droneCode}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t("admin.drones.hardware.assign.description")}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3.5 text-xs">
            {/* Bộ chọn Pi */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-medium text-foreground">
                  {t("admin.drones.hardware.assign.discovered")}
                </label>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  {t("admin.drones.hardware.assign.onlineCount", {
                    n: discoveredList.filter((d) => d.online).length,
                  })}
                </span>
              </div>

              <Select value={selectedPiKey} onValueChange={handleSelectPiChange}>
                <SelectTrigger className="h-10 text-xs border-border/80">
                  <SelectValue placeholder={t("admin.drones.hardware.assign.selectPlaceholder")} />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {discoveredList.map((pi) => (
                    <SelectItem key={pi.key} value={pi.key} className="text-xs py-2.5 cursor-pointer">
                      <div className="flex items-center justify-between gap-3 w-full">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                              pi.online ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                            }`}
                          />
                          <div className="flex flex-col text-left">
                            <span className="font-semibold text-foreground">
                              {pi.hostname}
                            </span>
                            <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                              <span className={pi.ipAddress ? "text-primary font-bold" : "text-amber-600 dark:text-amber-400"}>
                                IP: {pi.ipAddress || t("admin.drones.hardware.assign.noIp")}
                              </span>
                              <span>·</span>
                              <span>MAC: {pi.macAddress}</span>
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center">
                          {pi.isAssignedOther ? (
                            <Badge variant="destructive" className="text-[10px] py-0.5 px-2">
                              {t("admin.drones.hardware.assign.assignedTo", {
                                drone: pi.assignedDroneCode || `Drone #${pi.droneId}`,
                              })}
                            </Badge>
                          ) : pi.droneId === droneId ? (
                            <Badge variant="outline" className="text-[10px] py-0.5 px-2 text-primary border-primary">
                              {t("admin.drones.hardware.assign.assignedThis")}
                            </Badge>
                          ) : pi.online ? (
                            <Badge variant="outline" className="text-[10px] py-0.5 px-2 bg-emerald-50 text-emerald-700 border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-400">
                              {t("admin.lockers.status.active")}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] py-0.5 px-2 text-muted-foreground">
                              {t("admin.drones.hardware.offline")}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                  <SelectItem value="custom" className="text-xs py-2.5 border-t mt-1 font-medium text-primary">
                    <div className="flex items-center gap-2">
                      <Plus className="h-4 w-4" />
                      <span>{t("admin.drones.hardware.assign.customIp")}</span>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Chi tiết thiết bị được chọn (Live Preview) */}
            {selectedPiKey !== "custom" && selectedPi && (
              <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-medium text-xs text-foreground">
                    <Cpu className="h-3.5 w-3.5 text-purple-600" />
                    <span>{t("admin.drones.hardware.assign.selectedInfo")}</span>
                  </div>
                  {selectedPi.isAssignedOther ? (
                    <Badge variant="destructive" className="text-[10px] py-0 px-2 font-medium">
                      {t("admin.drones.hardware.assign.assignedToOther", {
                        drone: selectedPi.assignedDroneCode || `Drone #${selectedPi.droneId}`,
                      })}
                    </Badge>
                  ) : selectedPi.online ? (
                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-400/40 text-[10px] py-0 px-2 font-medium">
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {t("admin.drones.hardware.assign.activeOnline")}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-muted text-muted-foreground text-[10px] py-0 px-2">
                      {t("admin.drones.hardware.offline")}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-background rounded-md p-2 border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">{t("admin.drones.hardware.assign.piName")}</span>
                    <span className="font-semibold text-foreground truncate block">{selectedPi.hostname}</span>
                  </div>
                  <div className="bg-background rounded-md p-2 border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">{t("admin.drones.hardware.assign.ip")}</span>
                    <span className="font-mono font-bold text-primary truncate block">
                      {deviceIpInput || selectedPi.ipAddress || t("admin.drones.hardware.assign.noIp")}
                    </span>
                  </div>
                  <div className="bg-background rounded-md p-2 border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">{t("admin.drones.hardware.assign.mac")}</span>
                    <span className="font-mono font-medium text-foreground truncate block">{selectedPi.macAddress}</span>
                  </div>
                  <div className="bg-background rounded-md p-2 border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">{t("admin.drones.hardware.assign.hardwareRole")}</span>
                    <span className="font-medium text-foreground truncate block capitalize">{selectedPi.hardware || "Raspberry Pi"}</span>
                  </div>
                </div>

                {/* Nếu Pi chưa có IP, có thể để trống (MQTT sẽ tự cập nhật) hoặc nhập tay */}
                {!selectedPi.ipAddress && (
                  <div className="space-y-1 pt-1">
                    <label className="text-[11px] text-foreground font-semibold flex items-center gap-1">
                      {t("admin.drones.hardware.assign.enterIp")}
                    </label>
                    <Input
                      className="h-8 text-xs font-mono"
                      placeholder={t("admin.drones.hardware.assign.ipPlaceholder")}
                      value={deviceIpInput}
                      onChange={(e) => setDeviceIpInput(e.target.value)}
                    />
                    <p className="text-[10px] text-muted-foreground">
                      {t("admin.drones.hardware.assign.ipSaveHint")}
                    </p>
                  </div>
                )}

                {/* Cảnh báo nếu Pi này đang được gán cho drone khác */}
                {selectedPi.isAssignedOther ? (
                  <div className="text-[11px] text-destructive bg-destructive/10 p-2.5 rounded-md border border-destructive/30 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                    <span>
                      <Trans
                        t={t}
                        i18nKey="admin.drones.hardware.assign.takenWarning"
                        values={{ drone: selectedPi.assignedDroneCode || `Drone #${selectedPi.droneId}` }}
                        components={{ strong: <strong /> }}
                      />
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 p-2 rounded-md border border-emerald-500/20">
                    <Trans
                      t={t}
                      i18nKey="admin.drones.hardware.assign.syncHint"
                      values={{ code: droneCode }}
                      components={{ strong: <strong /> }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Chế độ nhập IP thủ công */}
            {selectedPiKey === "custom" && (
              <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                <label className="font-medium text-foreground text-xs flex items-center justify-between">
                  <span>{t("admin.drones.hardware.assign.customIpLabel")}</span>
                  <span className="text-destructive">{t("admin.drones.hardware.assign.required")}</span>
                </label>
                <Input
                  className="h-8 text-xs font-mono"
                  placeholder={t("admin.drones.hardware.assign.ipPlaceholder")}
                  value={customIp}
                  onChange={(e) => setCustomIp(e.target.value)}
                  autoFocus
                />
                <p className="text-[11px] text-muted-foreground">
                  {t("admin.drones.hardware.assign.customIpHint")}
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="border-t border-border/60 pt-3 flex items-center justify-between sm:justify-between w-full">
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setAssignModalOpen(false)}>
              {t("button.cancel")}
            </Button>
            <Button
              size="sm"
              onClick={handleAssign}
              disabled={
                assigning ||
                registering ||
                (!selectedPiKey && !customIp) ||
                (selectedPiKey === "custom" && !customIp.trim()) ||
                Boolean(selectedPi?.isAssignedOther)
              }
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium px-4"
            >
              {assigning || registering ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RadioTower className="mr-1.5 h-3.5 w-3.5" />
              )}
              {t("admin.drones.hardware.assign.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

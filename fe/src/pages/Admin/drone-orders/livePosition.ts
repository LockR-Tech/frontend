import { useEffect, useState } from "react";
import { useWebSocket } from "~/hooks/useWebSocket";
import type { DroneOrderTracking } from "~/stores/apis/admin/droneOrders";

const IN_FLIGHT = new Set(["LAUNCHING", "DEPARTED", "EN_ROUTE", "APPROACHING", "ARRIVED"]);

/** Snapshot `/topic/deliveries/{orderId}/position` của notification-service. */
export interface PositionSnapshot {
  /** Chặng của bản tin (`launching` … `arrived`, hoặc `returning` khi drone đã thả hàng bay về trạm). */
  status?: string | null;
  lat: number;
  lng: number;
  heading?: number | null;
  etaMinutes?: number | null;
  speed?: number | null;
  ts?: number | null;
}

/** F1-G22 — không nghe được bản tin mới quá chừng này thì thôi tin vị trí trực tiếp, dùng số của API. */
export const LIVE_POSITION_STALE_MS = 15_000;

export function isDroneInFlight(order: DroneOrderTracking): boolean {
  return !["COMPLETED", "CANCELED", "EXPIRED"].includes(order.status)
    && IN_FLIGHT.has(order.deliveryStage ?? "");
}

/** F1-G21 — drone đã thả hàng và đang bay về trạm (kể cả quá hạn, chưa ai xác nhận về). */
export function isDroneReturning(order: DroneOrderTracking): boolean {
  const status = order.returnFlight?.status;
  return status === "RETURNING" || status === "OVERDUE";
}

/** Có luồng vị trí trực tiếp để nghe: đang bay đi, hoặc đang bay về trạm. */
export function hasLivePositionFeed(order: DroneOrderTracking): boolean {
  return isDroneInFlight(order) || isDroneReturning(order);
}

/** Vị trí trực tiếp của một đơn qua STOMP; chỉ kết nối khi drone đang bay (đi hoặc về). */
export function useLivePosition(orderId: number, enabled: boolean): PositionSnapshot | null {
  const { connected, connect, disconnect, subscribe } = useWebSocket();
  // Gắn snapshot với đơn của nó để đổi sang đơn khác không hiện nhầm vị trí cũ.
  const [latest, setLatest] = useState<{ orderId: number; snapshot: PositionSnapshot } | null>(
    null,
  );

  // F1-G22 — drone mất tín hiệu (hoặc bộ giả lập đã ngừng phát vì chặng xong): bỏ bản tin cũ sau
  // LIVE_POSITION_STALE_MS, nếu không drone đứng im ở điểm cuối dù API vẫn ước vị trí mới.
  useEffect(() => {
    if (!latest) return;
    const id = window.setTimeout(
      () => setLatest((current) => (current === latest ? null : current)),
      LIVE_POSITION_STALE_MS,
    );
    return () => window.clearTimeout(id);
  }, [latest]);

  useEffect(() => {
    if (!enabled) return;
    connect();
    return () => disconnect();
  }, [orderId, enabled, connect, disconnect]);

  useEffect(() => {
    if (!enabled || !connected) return;
    const subscription = subscribe<PositionSnapshot>(
      `/topic/deliveries/${orderId}/position`,
      (next) => {
        if (typeof next?.lat === "number" && typeof next?.lng === "number") {
          setLatest({ orderId, snapshot: next });
        }
      },
    );
    return () => subscription?.unsubscribe();
  }, [orderId, enabled, connected, subscribe]);

  return enabled && latest?.orderId === orderId ? latest.snapshot : null;
}

/**
 * F1-G22 — bản tin trực tiếp còn khớp chặng đang vẽ không. Drone đã thả hàng (đang bay về) thì chỉ nhận bản tin
 * `returning`: bản tin cuối của chặng đi (tại tủ nhận) không được giữ drone đứng ở tủ nhận. Drone đã về trạm thì
 * drone đậu ở trạm, bỏ mọi bản tin.
 */
export function usableLivePosition(
  order: DroneOrderTracking,
  live: PositionSnapshot | null,
): PositionSnapshot | null {
  if (!live) return null;
  if (order.returnFlight?.status === "RETURNED") return null;
  const returningFix = (live.status ?? "").toLowerCase() === "returning";
  if (isDroneReturning(order)) return returningFix ? live : null;
  return returningFix ? null : live;
}

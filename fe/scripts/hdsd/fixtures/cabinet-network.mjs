// Dữ liệu giả cho ảnh HDSD tab "Mạng & màn hình" ở trang Điều khiển tủ: Wi-Fi của Pi (lệnh MQTT `wifi` status) và
// màn kiosk (`panel` → result.kiosk) — chỉ dùng khi chụp, tên mạng/IP giả.

function wifiStatus() {
  return {
    current: { connected: true, connection: 'LockR-Kho-5G', ssid: 'LockR-Kho-5G', signal: 48, band: '5 GHz', channel: 36,
      ip: '192.168.10.24' },
    saved: [
      { name: 'LockR-Kho-5G', ssid: 'LockR-Kho-5G', autoconnect: true, priority: 50, active: true },
      { name: 'LockR-Kho-2G', ssid: 'LockR-Kho-2G', autoconnect: true, priority: 40, active: false },
      { name: 'Dien-thoai-KTV', ssid: 'Dien-thoai-KTV', autoconnect: true, priority: 0, active: false },
    ],
    visible: [
      { ssid: 'LockR-Kho-5G', signal: 48, channel: 36, band: '5 GHz', security: 'WPA2', inUse: true },
      { ssid: 'LockR-Kho-2G', signal: 81, channel: 6, band: '2.4 GHz', security: 'WPA2', inUse: false },
      { ssid: 'Cafe-Tang-1', signal: 63, channel: 11, band: '2.4 GHz', security: 'WPA2', inUse: false },
      { ssid: 'Guest', signal: 35, channel: 1, band: '2.4 GHz', security: '', inUse: false },
    ],
    lastSwitch: { target: 'LockR-Kho-5G', previous: 'LockR-Kho-2G', trigger: 'admin', ok: true, reverted: false, error: null,
      at: '2026-12-10T08:15:00+00:00' },
    auto: { enabled: true, marginPercent: 20, minSignal: 50, intervalSeconds: 60, confirmRounds: 2, cooldownSeconds: 600,
      lastCheckAt: '2026-12-11T09:00:00+00:00',
      lastDecision: 'Thấy LockR-Kho-2G 81% mạnh hơn LockR-Kho-5G 48% — chờ lần quét sau để chắc chắn',
      candidate: { name: 'LockR-Kho-2G', ssid: 'LockR-Kho-2G', signal: 81, currentSignal: 48 } },
  };
}

const kiosk = {
  mode: 'customer', message: '', lang: null, reloadSeq: 3, homeSeq: 5, langSeq: 0, updatedAt: '2026-12-10T08:20:00+00:00',
  kioskOnline: true, kioskSeenSecondsAgo: 2, showing: 'customer',
};

export default function cabinetNetwork({ path, method }, h) {
  if (method !== 'GET') return undefined;
  if (/^\/api\/locker-technician\/cabinet\/\d+\/network$/.test(path)) {
    return h.ok({
      live: { accepted: true, status: 'SUCCESS', message: 'Tủ đã nhận lệnh Wi-Fi',
        result: { status: 'SUCCESS', action: 'status', result: wifiStatus() } },
      lastReport: { network: wifiStatus().current, receivedAt: '2026-12-11T09:00:30Z' },
    });
  }
  if (/^\/api\/locker-technician\/cabinet\/\d+\/panel$/.test(path)) {
    return h.ok({ accepted: true, status: 'SUCCESS', message: 'Tủ đã nhận lệnh trạng thái tủ', result: { lids: [], kiosk } });
  }
  return undefined;
}

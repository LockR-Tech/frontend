import {
  Award,
  Banknote,
  BatteryLow,
  BellRing,
  Bot,
  CloudSun,
  CreditCard,
  FlaskConical,
  Gift,
  Grid3x3,
  KeyRound,
  LockKeyhole,
  MapPin,
  Drone as DroneIcon,
  QrCode,
  Radar,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  TicketPercent,
  Timer,
  Undo2,
  Wrench,
  type LucideIcon,
} from "lucide-react";

// Icon của mục theo KHOÁ quy tắc đầu mục (không theo tên mục — tên đổi theo ngôn ngữ). Khớp từ trên xuống; mục mới
// chưa có ở đây dùng icon mặc định.
const ICON_RULES: [RegExp, LucideIcon][] = [
  [/(^|[.-])(demo|simulation)([.-]|$)/, FlaskConical],
  [/^app\.iot\.test-open/, QrCode],
  [/kiosk-qr/, QrCode],
  [/^app\.drone\.weather/, CloudSun],
  [/^app\.drone\.delivery/, Radar],
  [/incident/, ShieldAlert],
  [/voucher/, TicketPercent],
  [/receiver-notify/, BellRing],
  [/refund/, Undo2],
  [/require-payment|payment\.(enabled-methods|cash)/, CreditCard],
  [/rental/, KeyRound],
  [/low-battery/, BatteryLow],
  [/base-fee|delivery-fee|price/, Banknote],
  [/hours-limit|storage-max-hours/, Timer],
  [/^app\.(order\.)?drone/, DroneIcon],
  [/^app\.maintenance/, Wrench],
  [/^app\.locker/, Grid3x3],
  [/^app\.iot/, LockKeyhole],
  [/splash/, Smartphone],
  [/^app\.auth/, KeyRound],
  [/redeem/, Gift],
  [/^app\.loyalty/, Award],
  [/^app\.store/, MapPin],
  [/^app\.assistant/, Bot],
];

export function groupIcon(firstKey: string): LucideIcon {
  return ICON_RULES.find(([pattern]) => pattern.test(firstKey))?.[1] ?? SlidersHorizontal;
}

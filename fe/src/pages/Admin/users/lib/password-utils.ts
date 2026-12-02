export const MIN_ADMIN_PASSWORD_LENGTH = 6;
export const MAX_ADMIN_PASSWORD_LENGTH = 100;

export type AdminPasswordError = 'required' | 'tooShort' | 'tooLong' | 'mismatch';

/**
 * Kiểm tra mật khẩu mới admin nhập trước khi gửi lên user-service / auth-service.
 */
export function validateAdminNewPassword(
  newPassword: string,
  confirmPassword: string,
): AdminPasswordError | null {
  if (!newPassword.trim()) {
    return 'required';
  }
  if (newPassword.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return 'tooShort';
  }
  if (newPassword.length > MAX_ADMIN_PASSWORD_LENGTH) {
    return 'tooLong';
  }
  if (newPassword !== confirmPassword) {
    return 'mismatch';
  }
  return null;
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const ALL_CHARS = UPPER + LOWER + DIGITS;

function randomIndex(max: number): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Sinh mật khẩu tạm dễ đọc (tránh ký tự dễ nhầm như O/0, I/l/1) gồm chữ hoa, chữ thường và số.
 */
export function generateTemporaryPassword(length = 10): string {
  const targetLength = Math.max(MIN_ADMIN_PASSWORD_LENGTH, length);
  const chars = [
    UPPER[randomIndex(UPPER.length)],
    LOWER[randomIndex(LOWER.length)],
    DIGITS[randomIndex(DIGITS.length)],
  ];
  while (chars.length < targetLength) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

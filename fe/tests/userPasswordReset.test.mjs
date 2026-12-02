import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateTemporaryPassword,
  MAX_ADMIN_PASSWORD_LENGTH,
  MIN_ADMIN_PASSWORD_LENGTH,
  validateAdminNewPassword,
} from '../src/pages/Admin/users/lib/password-utils.ts';

test('validateAdminNewPassword rejects empty, short, too long, and mismatched passwords', () => {
  assert.equal(validateAdminNewPassword('   ', '   '), 'required');
  assert.equal(validateAdminNewPassword('12345', '12345'), 'tooShort');
  assert.equal(
    validateAdminNewPassword('a'.repeat(MAX_ADMIN_PASSWORD_LENGTH + 1), 'a'.repeat(MAX_ADMIN_PASSWORD_LENGTH + 1)),
    'tooLong',
  );
  assert.equal(validateAdminNewPassword('Secret123', 'Secret124'), 'mismatch');
  assert.equal(validateAdminNewPassword('Secret123', 'Secret123'), null);
});

test('generateTemporaryPassword produces readable mixed passwords meeting minimum length', () => {
  const pwd = generateTemporaryPassword();
  assert.ok(pwd.length >= MIN_ADMIN_PASSWORD_LENGTH);
  assert.equal(pwd.length, 10);
  assert.match(pwd, /[A-Z]/);
  assert.match(pwd, /[a-z]/);
  assert.match(pwd, /[0-9]/);
  assert.equal(/[O0Il1]/.test(pwd), false);
});

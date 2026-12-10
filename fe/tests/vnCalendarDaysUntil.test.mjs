import test from 'node:test';
import assert from 'node:assert/strict';
import { vnCalendarDaysUntil } from '../src/lib/datetime.ts';

test('vnCalendarDaysUntil matches VN calendar days even right after midnight (repro SCH-42 / SCH-43)', () => {
  // 2026-12-11 00:50:00 VN = 2026-12-10 17:50:00 UTC
  const now = new Date('2026-12-10T17:50:00Z');

  // SCH-42: due 08/12/2026 14:12:41 VN (07:12:41 UTC) -> overdue 3 days (not 2!)
  assert.equal(vnCalendarDaysUntil('2026-12-08T07:12:41', now), -3);

  // SCH-43: due 10/12/2026 15:44:50 VN (08:44:50 UTC) -> overdue 1 day (not 0 / due today!)
  assert.equal(vnCalendarDaysUntil('2026-12-10T08:44:50', now), -1);
});

test('vnCalendarDaysUntil returns 0 for any time on the same VN calendar day', () => {
  const now = new Date('2026-12-10T17:50:00Z'); // 2026-12-11 00:50 VN

  // 2026-12-11 00:01 VN
  assert.equal(vnCalendarDaysUntil('2026-12-10T17:01:00', now), 0);
  // 2026-12-11 23:59 VN
  assert.equal(vnCalendarDaysUntil('2026-12-11T16:59:00', now), 0);
});

test('vnCalendarDaysUntil returns exact positive calendar days for upcoming dates', () => {
  const now = new Date('2026-12-10T17:50:00Z'); // 2026-12-11 00:50 VN

  // Tomorrow late at night (2026-12-12 23:00 VN = 46h ahead) is still 1 calendar day
  assert.equal(vnCalendarDaysUntil('2026-12-12T16:00:00', now), 1);
  // Date-only string
  assert.equal(vnCalendarDaysUntil('2026-12-15', now), 4);
  // Invalid/empty inputs
  assert.equal(vnCalendarDaysUntil(null, now), null);
  assert.equal(vnCalendarDaysUntil('', now), null);
});

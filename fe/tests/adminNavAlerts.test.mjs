import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdminNavAlerts, isDroneReport } from '../src/lib/admin-nav-alerts.ts';

test('OPEN kiosk or drone reports trigger sidebar alerts even before becoming overdue', () => {
  const alerts = computeAdminNavAlerts({
    reports: [
      { status: 'OPEN', overdue: false, category: 'KIOSK', title: 'Kẹt cửa ô 2' },
    ],
  });
  assert.equal(alerts['/admin/kiosk-maintenance'], true);
  assert.equal(alerts['/admin/drone-maintenance'], false);

  const droneAlerts = computeAdminNavAlerts({
    reports: [
      { status: 'OPEN', overdue: false, droneUnitId: 5, title: 'Lỗi cảm biến' },
    ],
  });
  assert.equal(droneAlerts['/admin/kiosk-maintenance'], false);
  assert.equal(droneAlerts['/admin/drone-maintenance'], true);
});

test('IN_PROGRESS or RESOLVED reports do not trigger alert unless overdue or schedule awaits review', () => {
  const quiet = computeAdminNavAlerts({
    reports: [
      { status: 'IN_PROGRESS', overdue: false, category: 'KIOSK' },
      { status: 'RESOLVED', overdue: false, category: 'DRONE' },
    ],
  });
  assert.equal(quiet['/admin/kiosk-maintenance'], false);
  assert.equal(quiet['/admin/drone-maintenance'], false);

  const overdueOrReview = computeAdminNavAlerts({
    reports: [{ status: 'IN_PROGRESS', overdue: true, category: 'KIOSK' }],
    droneAwaitingReview: 1,
  });
  assert.equal(overdueOrReview['/admin/kiosk-maintenance'], true);
  assert.equal(overdueOrReview['/admin/drone-maintenance'], true);
});

test('isDroneReport detects drone reports via category, droneUnitId, cellType, locker, or keywords', () => {
  assert.equal(isDroneReport({ category: 'DRONE', title: 'Tủ kẹt cửa' }), true);
  assert.equal(isDroneReport({ category: 'KIOSK', droneUnitId: 9, title: 'Drone 09' }), false);
  assert.equal(isDroneReport({ droneUnitId: 3 }), true);
  assert.equal(isDroneReport({ cellType: 'DRONE' }), true);
  assert.equal(isDroneReport({ lockerName: 'Trạm Drone A' }), true);
  assert.equal(isDroneReport({ description: 'Cảnh báo mất thăng bằng khi hạ cánh' }), true);
  assert.equal(isDroneReport({ title: 'Kẹt cửa ô tủ #4' }), false);
});

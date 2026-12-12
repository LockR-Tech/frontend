import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_REALTIME_ALL_TAGS, ADMIN_REALTIME_TOPICS, tagsForRealtimeMessage } from '../src/lib/admin-realtime-tags.ts';

test('order and payment events refresh order, dashboard, payment and revenue pages', () => {
  const tags = tagsForRealtimeMessage('/topic/orders', { type: 'order.status.changed' });
  for (const tag of ['Orders', 'Dashboard', 'Payments', 'Revenue', 'DroneOrders']) assert.ok(tags.includes(tag), tag);
});

test('admin data changes map each entity to the pages that show it', () => {
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'USER' }), ['Users', 'Dashboard']);
  assert.ok(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'REFUND' }).includes('PaymentRefunds'));
  // Ví đã gỡ khỏi sản phẩm: tin ví/rút tiền cũ (nếu còn) không làm mới trang nào.
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'WITHDRAWAL' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'wallet' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'LOYALTY' }), ['Loyalty']);
  assert.ok(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'FEEDBACK' }).includes('Notifications'));
});

test('maintenance, catalog and locker events reach maintenance, drone, promotion and store pages', () => {
  for (const entity of ['REPORT', 'SCHEDULE', 'LOCKER', 'DEVICE']) {
    assert.deepEqual(tagsForRealtimeMessage('/topic/staff/maintenance', { entity }), ['Lockers'], entity);
  }
  assert.deepEqual(tagsForRealtimeMessage('/topic/staff/maintenance', { entity: 'DRONE' }), ['Drones']);
  assert.ok(tagsForRealtimeMessage('/topic/staff/maintenance', { entity: 'DRONE_INCIDENT' }).includes('DroneIncidents'));
  // F1-G27: KTV bàn giao kiện rơi về hub ⇒ trang Đồ lưu kho (searchAdminOrders → 'Orders') làm mới ngay.
  assert.ok(tagsForRealtimeMessage('/topic/staff/maintenance', { entity: 'DRONE_INCIDENT' }).includes('Orders'));
  assert.deepEqual(tagsForRealtimeMessage('/topic/public/catalog', { entity: 'PROMOTION' }), ['Promotions']);
  assert.ok(tagsForRealtimeMessage('/topic/public/catalog', { entity: 'STORE' }).includes('Stores'));
  assert.deepEqual(tagsForRealtimeMessage('/topic/public/locker-availability', { lockerId: 3 }), ['Lockers']);
});

test('unknown topics or entities refresh nothing', () => {
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'SOMETHING' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/staff/maintenance', {}), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/unknown', { entity: 'USER' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/admin/changes', null), []);
});

test('the bridge listens to every topic it maps', () => {
  for (const topic of ADMIN_REALTIME_TOPICS) {
    assert.ok(Array.isArray(tagsForRealtimeMessage(topic, { entity: 'ORDER' })), topic);
  }
});

test('order events also refresh promotions (usage count changes when a code is used)', () => {
  assert.ok(tagsForRealtimeMessage('/topic/orders', { type: 'order.status.changed' }).includes('Promotions'));
  assert.ok(tagsForRealtimeMessage('/topic/admin/changes', { entity: 'ORDER' }).includes('Promotions'));
});

test('technician GPS / shift presence on the notification topic does not refresh notification pages', () => {
  assert.deepEqual(tagsForRealtimeMessage('/topic/notifications', { type: 'technician.presence.updated' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/notifications', { type: 'TECHNICIAN_PRESENCE_UPDATED' }), []);
  assert.deepEqual(tagsForRealtimeMessage('/topic/notifications', { type: 'ORDER_READY' }), ['Notifications', 'NotificationStats']);
});

test('reconnect resync covers every tag a realtime message can refresh', () => {
  const all = new Set(ADMIN_REALTIME_ALL_TAGS);
  const entities = ['USER', 'ORDER', 'PAYMENT', 'REFUND', 'LOYALTY', 'FEEDBACK', 'REPORT', 'SCHEDULE', 'LOCKER',
    'DEVICE', 'DRONE', 'DRONE_ORDER', 'DRONE_INCIDENT', 'PROMOTION', 'STORE'];
  for (const topic of ADMIN_REALTIME_TOPICS) {
    for (const entity of entities) {
      for (const tag of tagsForRealtimeMessage(topic, { entity })) assert.ok(all.has(tag), `${topic} ${entity} → ${tag}`);
    }
  }
});

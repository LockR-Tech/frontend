import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRefundIncidentPath,
  buildRefundOrderPath,
  buildRefundUserPath,
  compensationIncidentCode,
  filterRefundUserSummaries,
  groupRefundsByUser,
} from '../src/lib/refund-history.ts';

const baseRefund = (overrides = {}) => ({
  id: 1,
  paymentId: 100,
  orderId: 200,
  amount: 25000,
  status: 'COMPLETED',
  reason: 'Hư hỏng ô tủ',
  transactionId: 'RF-1',
  processedByUserId: 1,
  requestedAt: '2026-12-01T10:00:00Z',
  processedAt: '2026-12-01T11:00:00Z',
  userId: 10,
  paymentMethod: 'SEPAY',
  paymentAmount: 50000,
  paymentReferenceId: 'PAY-100',
  order: {
    id: 200,
    orderCode: 'ORD-200',
    type: 'SEND',
    serviceCategory: null,
    status: 'CANCELED',
    paymentStatus: 'REFUNDED',
    totalPrice: 50000,
    lockerId: 1,
    createdAt: '2026-12-01T09:00:00Z',
  },
  customer: {
    id: 10,
    fullName: 'Nguyễn Văn A',
    phoneNumber: '0901234567',
    email: 'a@example.com',
  },
  processedBy: null,
  ...overrides,
});

test('groupRefundsByUser aggregates counts, amounts, latest ticket, and sorts newest user first', () => {
  const summaries = groupRefundsByUser([
    baseRefund({ id: 1, userId: 10, amount: 20000, status: 'COMPLETED', requestedAt: '2026-12-01T10:00:00Z' }),
    baseRefund({ id: 2, userId: 10, amount: 15000, status: 'PENDING', requestedAt: '2026-12-02T08:00:00Z', orderId: 201, order: { id: 201, orderCode: 'ORD-201', type: 'SEND', serviceCategory: null, status: 'CANCELED', paymentStatus: 'PAID', totalPrice: 15000, lockerId: 1, createdAt: null } }),
    baseRefund({
      id: 3,
      userId: 20,
      amount: 30000,
      status: 'REJECTED',
      requestedAt: '2026-12-02T09:00:00Z',
      customer: { id: 20, fullName: 'Trần Thị B', phoneNumber: '0987654321', email: 'b@example.com' },
    }),
  ]);

  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].userId, 20);
  assert.equal(summaries[0].rejectedCount, 1);
  assert.equal(summaries[0].completedAmount, 0);

  const user10 = summaries[1];
  assert.equal(user10.userId, 10);
  assert.equal(user10.totalCount, 2);
  assert.equal(user10.completedCount, 1);
  assert.equal(user10.pendingCount, 1);
  assert.equal(user10.completedAmount, 20000);
  assert.equal(user10.pendingAmount, 15000);
  assert.equal(user10.latestRefund.id, 2);
  assert.equal(user10.refunds[0].id, 2);
});

test('filterRefundUserSummaries searches customer fields, orderCode, payment ref, and incident code', () => {
  const summaries = groupRefundsByUser([
    baseRefund({ id: 5, userId: 10, order: { id: 205, orderCode: 'ORD-205', type: 'DRONE_DELIVERY', serviceCategory: null, status: 'CANCELED', paymentStatus: 'REFUNDED', totalPrice: 50000, lockerId: 1, createdAt: null }, reason: '[Bồi thường sự cố DPI-77] Rơi gói hàng' }),
    baseRefund({ id: 6, userId: 20, paymentReferenceId: 'SEPAY-999', customer: { id: 20, fullName: 'Lê Minh C', phoneNumber: '0911111111', email: 'c@example.com' } }),
  ]);

  assert.equal(filterRefundUserSummaries(summaries, 'ord-205').length, 1);
  assert.equal(filterRefundUserSummaries(summaries, 'DPI-77').length, 1);
  assert.equal(filterRefundUserSummaries(summaries, 'SEPAY-999').length, 1);
  assert.equal(filterRefundUserSummaries(summaries, 'Lê Minh C')[0].userId, 20);
  assert.equal(filterRefundUserSummaries(summaries, 'nonexistent').length, 0);
});

test('detail route builders resolve order, user, and incident links cleanly', () => {
  assert.equal(buildRefundOrderPath({ orderId: 42, order: null }), '/admin/orders/42');
  assert.equal(buildRefundUserPath(10), '/admin/users/10?tab=refunds');
  assert.equal(buildRefundUserPath(null), null);
  assert.equal(compensationIncidentCode('[Bồi thường sự cố DPI-12] Hỏng'), 'DPI-12');
  assert.equal(buildRefundIncidentPath('DPI-12', 'ORD-99'), '/admin/drone-incidents?order=ORD-99');
});

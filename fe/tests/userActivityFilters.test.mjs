import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAssistantConversations,
  filterFeedbacks,
  filterLoyaltyHistory,
  filterNotifications,
  filterRefunds,
  filterReports,
} from '../src/lib/user-activity-filters.ts';

test('single-character search matches refunds, loyalty, feedback, reports, notifications, and assistant immediately', () => {
  assert.equal(
    filterRefunds(
      [{ id: 1, paymentId: 2, orderId: 3, amount: 1000, status: 'PENDING', reason: 'Kẹt ô', transactionId: null, processedByUserId: null, requestedAt: null, processedAt: null, userId: 1, paymentMethod: 'SEPAY', paymentAmount: 1000, paymentReferenceId: null, order: null, customer: null, processedBy: null }],
      { q: 'k' },
    ).length,
    1,
  );

  assert.equal(
    filterLoyaltyHistory(
      [
        { id: 1, points: 100, type: 'ORDER_EARN', orderId: 42, createdAt: null },
        { id: 2, points: -50, type: 'REDEEM', orderId: 99, createdAt: null },
      ],
      { q: '4', type: 'ALL' },
    ).length,
    1,
  );

  assert.equal(
    filterFeedbacks(
      [
        { id: 1, rating: 5, comment: 'Rất nhanh', relatedOrderId: 10, orderCode: 'ORD-10', isResolved: true, createdAt: '' },
        { id: 2, rating: 2, comment: 'Chậm', relatedOrderId: 11, orderCode: 'ORD-11', isResolved: false, createdAt: '' },
      ],
      { q: 'c', ratingFilter: 'LOW' },
    ).length,
    1,
  );

  assert.equal(
    filterReports(
      [{ id: 7, title: 'Hỏng chốt', status: 'OPEN', lockerId: 3, lockerCode: 'T-01' }],
      { q: 'h', status: 'OPEN' },
    ).length,
    1,
  );

  assert.equal(
    filterNotifications(
      [{ id: 5, title: 'Đơn mới', message: 'Bạn có đơn', referenceType: 'ORDER', relatedOrderId: 8 }],
      { q: 'b', referenceType: 'ORDER' },
    ).length,
    1,
  );
});

test('filterAssistantConversations matches customer question or bot reply with single char and replyState', () => {
  const rows = [
    {
      id: 1,
      userId: 14,
      title: 'Phí gửi đồ qua đêm?',
      lastAnswer: 'Phí theo bảng giá niêm yết là 1.000đ/giờ.',
      lastAnswerRefused: false,
      messageCount: 2,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 2,
      userId: 14,
      title: 'Câu hỏi ngoài phạm vi',
      lastAnswer: 'Tài liệu hiện chưa đề cập thông tin này.',
      lastAnswerRefused: true,
      messageCount: 2,
      createdAt: null,
      updatedAt: null,
    },
  ];

  assert.equal(filterAssistantConversations(rows, { q: 'n', replyState: 'ANSWERED' }).length, 1);
  assert.equal(filterAssistantConversations(rows, { q: 'n', replyState: 'REFUSED' }).length, 1);
  assert.equal(filterAssistantConversations(rows, { q: 'g', replyState: 'ALL' })[0].id, 1);
});

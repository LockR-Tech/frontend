import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEffectiveNextAction } from '../src/pages/Admin/orders/lib/order-next-action.ts';

test('resolveEffectiveNextAction upgrades PAY_AND_DROP to DROP_ITEMS when order has no remaining amount due', () => {
  assert.equal(
    resolveEffectiveNextAction(
      {
        status: 'INITIALIZED',
        type: 'STORAGE',
        nextAction: 'PAY_AND_DROP',
        paymentStatus: 'PAID',
        paymentRequired: true,
        fees: { totalPrice: 4500 },
        payment: { paidAmount: 4500, outstandingAmount: 0 },
      },
      { paidAmount: 4500, amountDue: 0, totalPrice: 4500 },
    ),
    'DROP_ITEMS',
  );

  assert.equal(
    resolveEffectiveNextAction({
      status: 'INITIALIZED',
      type: 'STORAGE',
      nextAction: 'PAY_AND_DROP',
      paymentStatus: 'UNPAID',
      paymentRequired: true,
      fees: { totalPrice: 4500 },
      payment: { paidAmount: 0, outstandingAmount: 4500 },
    }),
    'PAY_AND_DROP',
  );
});

test('resolveEffectiveNextAction keeps closed orders empty', () => {
  assert.equal(
    resolveEffectiveNextAction({
      status: 'COMPLETED',
      nextAction: 'PICKUP',
    }),
    null,
  );
});

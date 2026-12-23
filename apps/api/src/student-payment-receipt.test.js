import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudentPaymentReceiptNumber } from './student-payment-receipt.js';

test('creates a stable receipt number from the complete payment UUID', () => {
  const payment = {
    id: '92786f10-dac3-46bc-bd3e-6a2585ea3a0b',
    recorded_at: '2026-12-23T10:15:00.000Z'
  };
  const expected = 'UPR-20261223-92786F10DAC346BCBD3E6A2585EA3A0B';
  assert.equal(createStudentPaymentReceiptNumber(payment), expected);
  assert.equal(createStudentPaymentReceiptNumber(payment), expected);
});

test('uses an explicit undated marker for invalid timestamps', () => {
  assert.equal(
    createStudentPaymentReceiptNumber({
      id: '92786f10-dac3-46bc-bd3e-6a2585ea3a0b',
      recorded_at: 'not-a-date'
    }),
    'UPR-UNDATED-92786F10DAC346BCBD3E6A2585EA3A0B'
  );
});

test('rejects missing or malformed payment identifiers', () => {
  assert.throws(() => createStudentPaymentReceiptNumber({ recorded_at: '2026-12-23' }), TypeError);
  assert.throws(() => createStudentPaymentReceiptNumber({ id: 'not-a-uuid', recorded_at: '2026-12-23' }), TypeError);
});

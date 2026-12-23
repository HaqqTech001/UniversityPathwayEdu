export function createStudentPaymentReceiptNumber(payment) {
  const id = String(payment?.id || '').replace(/-/g, '').toUpperCase();
  if (!/^[0-9A-F]{32}$/.test(id)) {
    throw new TypeError('A valid payment UUID is required to create a receipt number.');
  }
  const date = new Date(payment?.recorded_at);
  const datePart = Number.isNaN(date.getTime())
    ? 'UNDATED'
    : date.toISOString().slice(0, 10).replace(/-/g, '');
  return 'UPR-' + datePart + '-' + id;
}

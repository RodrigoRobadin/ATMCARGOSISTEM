import test from 'node:test';
import assert from 'node:assert/strict';
import { convertInvoiceAmount, invoiceConversionRate, resolveInstallationLineNo } from '../src/services/operationExpenseControl.js';

test('invoice rate takes precedence over the operation control rate', () => {
  assert.equal(invoiceConversionRate(7900, 7600), 7900);
  assert.equal(invoiceConversionRate(null, 7600), 7600);
  assert.equal(invoiceConversionRate(null, null), null);
});

test('PYG supplier bill is compared to USD quote with the bill rate, then control fallback', () => {
  assert.equal(convertInvoiceAmount(7_900_000, 'PYG', 'USD', 7900, 7600), 1000);
  assert.equal(convertInvoiceAmount(7_600_000, 'PYG', 'USD', null, 7600), 1000);
  assert.equal(convertInvoiceAmount(7_900_000, 'PYG', 'USD', null, null), null);
  assert.equal(convertInvoiceAmount(1000, 'USD', 'USD', null, null), 1000);
});

test('installation item is selected by line number, not editable text', () => {
  const lines = [{ line_no: 1, description: 'Ferreteria' }, { line_no: 2, description: 'Ferreteria' }];
  assert.equal(resolveInstallationLineNo('2', lines), 2);
  assert.equal(resolveInstallationLineNo('', lines), null);
  assert.throws(() => resolveInstallationLineNo(3, lines));
  assert.throws(() => resolveInstallationLineNo('x', lines));
});

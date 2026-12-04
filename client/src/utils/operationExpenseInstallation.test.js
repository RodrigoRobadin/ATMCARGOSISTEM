import test from 'node:test';
import assert from 'node:assert/strict';
import { installationLineForInvoice } from './operationExpenseInstallation.js';

test('explicit installation line wins even when descriptions repeat', () => {
  const lines = [{ line_no: 1, description: 'Ferreteria' }, { line_no: 2, description: 'Ferreteria' }];
  assert.equal(installationLineForInvoice({ installation_line_no: 2, expense_concept: 'Otro' }, lines), lines[1]);
  assert.equal(installationLineForInvoice({ expense_concept: 'Ferreteria' }, lines), null);
});

test('legacy invoice is matched only when its concept is unique', () => {
  const lines = [{ line_no: 1, description: 'Peaje' }, { line_no: 2, description: 'Ferreteria' }];
  assert.equal(installationLineForInvoice({ expense_concept: ' peaje ' }, lines), lines[0]);
  assert.equal(installationLineForInvoice({ expense_concept: '' }, lines), null);
});

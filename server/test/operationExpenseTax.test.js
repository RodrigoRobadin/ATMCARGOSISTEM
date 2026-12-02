import test from 'node:test';
import assert from 'node:assert/strict';
import { taxModeFromExpenseItems } from '../src/services/operationExpenseTax.js';

test('an entirely exempt supplier invoice stays exempt', () => {
  assert.equal(taxModeFromExpenseItems({ exento: 100000 }), 'exento');
});

test('taxable and exempt items remain mixed', () => {
  assert.equal(taxModeFromExpenseItems({ gravado10: 80000, exento: 20000 }), 'mixto');
  assert.equal(taxModeFromExpenseItems({ gravado10: 80000, gravado5: 20000 }), 'mixto');
});

test('existing single taxable rates are unchanged', () => {
  assert.equal(taxModeFromExpenseItems({ gravado10: 100000 }), 'solo10');
  assert.equal(taxModeFromExpenseItems({ gravado5: 100000 }), 'solo5');
});

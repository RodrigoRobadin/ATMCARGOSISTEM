import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileIndustrialItemField } from './industrialItemIdentity.js';

test('new quote values replace an older generator snapshot', () => {
  assert.deepEqual(
    reconcileIndustrialItemField({ equipment_name: 'Puerta anterior', quote_equipment_name: 'Puerta anterior' }, { equipment_name: 'Acceso norte' }, 'equipment_name'),
    { value: 'Acceso norte', source: 'Acceso norte' }
  );
});

test('generator edits remain when the quote source has not changed', () => {
  assert.deepEqual(
    reconcileIndustrialItemField({ sector: 'Deposito', quote_sector: 'Planta' }, { sector: 'Planta' }, 'sector'),
    { value: 'Deposito', source: 'Planta' }
  );
});

test('new quote values win over legacy snapshots without a baseline', () => {
  assert.equal(reconcileIndustrialItemField({ sector: 'Anterior' }, { sector: 'Produccion' }, 'sector').value, 'Produccion');
  assert.equal(reconcileIndustrialItemField({ sector: 'Anterior' }, {}, 'sector').value, 'Anterior');
});

test('clearing a quote field clears its prior value in the budget', () => {
  assert.equal(reconcileIndustrialItemField({ sector: 'Deposito', quote_sector: 'Deposito' }, { sector: '' }, 'sector').value, '');
});

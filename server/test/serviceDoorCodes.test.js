import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDoorPrefix, branchDoorPrefix, nextDoorNumber, formatDoorCode } from '../src/services/serviceDoorCodes.js';

test('new equipment prefixes follow commercial name and branch location', () => {
  assert.equal(branchDoorPrefix('Fortis', 'Fortis Coronel Oviedo'), 'FCO');
  assert.equal(branchDoorPrefix('Fortis', 'Fortis Capiatá'), 'FCAP');
  assert.equal(branchDoorPrefix('Fortis', 'Casa matriz'), 'FCM');
  assert.equal(branchDoorPrefix('Fortis', 'Fortis Ciudad del Este'), 'FCDE');
  assert.equal(formatDoorCode('FCAP', 1), 'FCAP001');
  assert.equal(nextDoorNumber([{ ref_int: 'FCAP001' }, { ref_int: 'FCO004' }], 'FCAP'), 2);
  assert.equal(branchDoorPrefix('Fortis', 'Fortis'), '');
});

test('door codes use the first three letters without accents or punctuation', () => {
  assert.equal(normalizeDoorPrefix('Paresa'), 'PAR');
  assert.equal(normalizeDoorPrefix('  Minerva Foods'), 'MIN');
  assert.equal(normalizeDoorPrefix('Ñandú S.A.'), 'NAN');
});

test('door numbering is per prefix and skips existing references', () => {
  const references = [
    { ref_int: 'PAR001' },
    { ref_int: 'PAR010' },
    { ref_int: 'MIN004' },
    { ref_int: 'PAR-Legacy' },
  ];
  assert.equal(formatDoorCode('PAR', nextDoorNumber(references, 'PAR')), 'PAR011');
  assert.equal(formatDoorCode('MIN', nextDoorNumber(references, 'MIN')), 'MIN005');
  assert.equal(formatDoorCode('ABC', nextDoorNumber(references, 'ABC')), 'ABC001');
  assert.equal(nextDoorNumber(references, 'PAR', 15), 15);
});

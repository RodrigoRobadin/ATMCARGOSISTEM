import assert from 'node:assert/strict';
import test from 'node:test';
import { organizationNames } from './organizationIdentity.js';

test('service operation shows legal and commercial organization names', () => {
  assert.equal(
    organizationNames({ org_razon_social: 'Muster S.A.', org_name: 'Fortis' }),
    'Muster S.A. · Fortis'
  );
});

test('service operation avoids repeating the same name', () => {
  assert.equal(
    organizationNames({ razon_social: 'ATM Cargo SRL', name: 'atm cargo srl' }),
    'ATM Cargo SRL'
  );
});

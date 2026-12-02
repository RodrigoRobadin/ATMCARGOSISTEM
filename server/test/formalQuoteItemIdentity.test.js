import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormalQuoteHtml } from '../src/services/formalQuotePdf.js';

const branding = { city: 'Asunción', footerWeb: '', footerAddress: '', footerPhone: '' };

test('formal quote prints equipment name and sector beside the item observation', () => {
  const html = buildFormalQuoteHtml({ items: [{ servicio: 'Puerta RP', cantidad: 1, observacion: 'Instalación', equipment_name: 'Acceso norte', sector: 'Depósito <A>' }] }, branding);
  assert.match(html, /<strong>Nombre:<\/strong> Acceso norte/);
  assert.match(html, /<strong>Sector:<\/strong> Depósito &lt;A&gt;/);
  assert.match(html, /Instalación/);
  assert.doesNotMatch(html, /Depósito <A>/);
});

test('older items do not gain empty name or sector labels', () => {
  const html = buildFormalQuoteHtml({ items: [{ servicio: 'Puerta RP', cantidad: 1, observacion: 'Instalación' }] }, branding);
  assert.doesNotMatch(html, /<strong>Sector:<\/strong>/);
  assert.doesNotMatch(html, /<strong>Nombre:<\/strong>\s*<\/div>/);
});

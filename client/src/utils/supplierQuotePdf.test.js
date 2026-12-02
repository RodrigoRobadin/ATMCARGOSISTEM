import test from "node:test";
import assert from "node:assert/strict";
import { parseSupplierQuotePage, parseSupplierQuoteLogisticsPage } from "./supplierQuotePdf.js";

const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });

test("imports a supplier line without treating its cost as a sale price", () => {
  const result = parseSupplierQuotePage([
    item("Cantidad", 50, 560), item("Descripción", 250, 560), item("Valor Unit. (US$)", 450, 560),
    item("Puerta rápida enrollable modelo RP", 220, 545),
    item(";", 333, 545),
    item("Dimensiones: 1.550mm x 2.110mm.", 199, 464),
    item("2", 66, 504), item("501.006.003", 116, 505), item("3.950,00", 466, 505),
    item("TOTAL FCA BRASIL (US$)", 242, 447),
  ]);
  assert.deepEqual(result, [{
    name: "Puerta rápida enrollable modelo RP",
    description: "Dimensiones: 1.550mm x 2.110mm.",
    quantity: 2,
    supplierCode: "501.006.003",
    unitCostUsd: 3950,
  }]);
});

test("unsupported layouts do not fabricate offer items", () => {
  assert.deepEqual(parseSupplierQuotePage([item("Puerta RP", 200, 500)]), []);
});

test("extracts editable freight suggestions from the supplier proforma", () => {
  assert.deepEqual(parseSupplierQuoteLogisticsPage([
    item("TOTAL FCA BRASIL (US$)", 242, 447), item("7.900,00", 528, 447),
    item("Peso Neto Total (Kgs)", 410, 437), item("380,00", 531, 437),
    item("01 Caja de madera de dimensiones: 3.500mm x 750mm x 760mm.", 95, 433),
    item("Peso Bruto Total (Kgs)", 409, 427), item("470,00", 531, 427),
  ]), {
    cant_bultos: "1", peso_bruto: "470", peso_neto: "380",
    bulto_largo_mm: "3500", bulto_ancho_mm: "750", bulto_alto_mm: "760",
    vol_m3: "1.995", valor_declarado_usd: "7900",
    instrucciones_carga: "01 Caja de madera de dimensiones: 3.500mm x 750mm x 760mm.",
  });
});

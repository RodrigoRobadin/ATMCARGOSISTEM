const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();

export function parseSupplierQuotePage(textItems) {
  const items = textItems
    .filter((item) => clean(item.str))
    .map((item) => ({ text: clean(item.str), x: item.transform[4], y: item.transform[5] }));
  const header = items.find((item) => /descripci[oó]n/i.test(item.text) && /cantidad/i.test(items.filter((other) => Math.abs(other.y - item.y) < 3).map((other) => other.text).join(" ")));
  const total = items.find((item) => /total\s+(?:fca|fob|exw|cif)/i.test(item.text));
  if (!header || !total || total.y >= header.y) return [];
  const headerText = items.filter((item) => Math.abs(item.y - header.y) < 3).map((item) => item.text).join(" ");
  const isUsd = /(?:US\$|USD)/i.test(headerText);

  const rows = items.filter((item) => item.y < header.y - 3 && item.y > total.y + 3);
  const quantities = rows.filter((item) => item.x < 100 && /^\d{1,4}$/.test(item.text)).sort((a, b) => b.y - a.y);
  return quantities.map((quantity, index) => {
    const nextY = quantities[index + 1]?.y ?? total.y;
    const upperY = index === 0 ? header.y : quantities[index - 1].y;
    const descriptionLines = rows
      .filter((item) => item.x >= 170 && item.x < 395 && item.y < upperY && item.y > nextY)
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const sameRow = rows.filter((item) => Math.abs(item.y - quantity.y) < 4);
    const unitPrice = sameRow.find((item) => item.x >= 440 && item.x < 510 && /^[\d.,]+$/.test(item.text));
    const code = sameRow.find((item) => item.x >= 100 && item.x < 170);
    const [name, ...details] = descriptionLines.map((item) => item.text);
    return {
      name: clean(name).replace(/;$/, ""),
      description: clean(details.join(" ")).replace(/^;\s*/, ""),
      quantity: Number(quantity.text),
      supplierCode: clean(code?.text),
      unitCostUsd: isUsd && unitPrice ? Number(unitPrice.text.replace(/\./g, "").replace(",", ".")) : null,
    };
  }).filter((item) => item.name && item.quantity > 0);
}

function decimal(text) {
  const value = String(text || "").replace(/[^\d.,]/g, "").trim();
  if (!value) return "";
  const normalized = value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value;
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? String(number) : "";
}

export function parseSupplierQuoteLogisticsPage(textItems) {
  const items = textItems
    .filter((item) => clean(item.str))
    .map((item) => ({ text: clean(item.str), x: item.transform[4], y: item.transform[5] }));
  const line = (pattern) => {
    const label = items.find((item) => pattern.test(item.text));
    if (!label) return [];
    return items.filter((item) => Math.abs(item.y - label.y) < 3).sort((a, b) => a.x - b.x);
  };
  const amount = (pattern) => {
    const row = line(pattern);
    return decimal(row.filter((item) => /^[\d.,]+$/.test(item.text)).at(-1)?.text);
  };
  const packing = items.find((item) => /\b(?:caja|bulto|embalaje)\b/i.test(item.text) && /mm\b/i.test(item.text));
  const match = packing?.text.match(/^(\d+)\s+.*?(\d[\d.]*)\s*mm\s*[x×]\s*(\d[\d.]*)\s*mm\s*[x×]\s*(\d[\d.]*)\s*mm/i);
  const length = match ? decimal(match[2].replace(/\./g, "")) : "";
  const width = match ? decimal(match[3].replace(/\./g, "")) : "";
  const height = match ? decimal(match[4].replace(/\./g, "")) : "";
  const packages = match ? String(Number(match[1])) : "";
  const volume = length && width && height && packages
    ? String(Number(((Number(length) * Number(width) * Number(height) * Number(packages)) / 1e9).toFixed(4)))
    : "";
  const totalLine = line(/total\s+(?:fca|fob|exw|cif)/i);
  const isUsd = totalLine.some((item) => /(?:US\$|USD)/i.test(item.text));
  return {
    cant_bultos: packages,
    peso_bruto: amount(/peso\s+bruto\s+total/i),
    peso_neto: amount(/peso\s+neto\s+total/i),
    bulto_largo_mm: length,
    bulto_ancho_mm: width,
    bulto_alto_mm: height,
    vol_m3: volume,
    valor_declarado_usd: isUsd ? amount(/total\s+(?:fca|fob|exw|cif)/i) : "",
    instrucciones_carga: packing?.text || "",
  };
}

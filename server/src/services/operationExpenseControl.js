export function invoiceConversionRate(invoiceRate, controlRate) {
  const own = Number(invoiceRate);
  if (Number.isFinite(own) && own > 1) return own;
  const shared = Number(controlRate);
  return Number.isFinite(shared) && shared > 1 ? shared : null;
}

export function convertInvoiceAmount(amount, fromCurrency, toCurrency, invoiceRate, controlRate) {
  const source = String(fromCurrency || 'PYG').toUpperCase().replace(/^GS$/, 'PYG');
  const target = String(toCurrency || 'PYG').toUpperCase().replace(/^GS$/, 'PYG');
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  if (source === target) return value;
  const rate = invoiceConversionRate(invoiceRate, controlRate);
  if (!rate) return null;
  if (source === 'PYG' && target === 'USD') return value / rate;
  if (source === 'USD' && target === 'PYG') return value * rate;
  return null;
}

export function resolveInstallationLineNo(value, lines) {
  if (value === null || value === undefined || value === '') return null;
  const lineNo = Number(value);
  if (!Number.isInteger(lineNo) || lineNo < 1 || !Array.isArray(lines)
      || !lines.some((line) => Number(line.line_no) === lineNo)) {
    throw new Error('Selecciona un item de instalacion valido para esta cotizacion.');
  }
  return lineNo;
}

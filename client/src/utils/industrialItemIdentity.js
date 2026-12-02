export function reconcileIndustrialItemField(savedItem, quoteItem, field) {
  const source = String(quoteItem?.[field] ?? '');
  const sourceKey = `quote_${field}`;
  const hasPreviousSource = savedItem != null && Object.prototype.hasOwnProperty.call(savedItem, sourceKey);
  const previousSource = String(savedItem?.[sourceKey] ?? '');
  const saved = savedItem?.[field];

  const value = hasPreviousSource
    ? (source !== previousSource ? source : String(saved ?? source))
    : (source || String(saved ?? ''));

  return { value, source };
}

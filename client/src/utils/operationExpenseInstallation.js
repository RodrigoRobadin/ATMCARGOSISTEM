export function installationLineForInvoice(invoice, lines) {
  if (invoice.installation_line_no) {
    return lines.find((line) => Number(line.line_no) === Number(invoice.installation_line_no)) || null;
  }
  const concept = String(invoice.expense_concept || '').trim().toLowerCase();
  if (!concept) return null;
  const matches = lines.filter((line) => String(line.description || '').trim().toLowerCase() === concept);
  return matches.length === 1 ? matches[0] : null;
}

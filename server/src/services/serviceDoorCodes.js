export function normalizeDoorPrefix(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
}

export function branchDoorPrefix(commercialName, branchName) {
  const words = (value) => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().match(/[A-Z]+/g) || [];
  const company = words(commercialName);
  const branch = words(branchName);
  const location = branch.length >= company.length &&
    company.every((part, index) => branch[index] === part)
    ? branch.slice(company.length) : branch;
  const initial = company[0]?.[0] || '';
  if (!initial || !location.length) return '';
  return initial + (location.length === 1
    ? location[0].slice(0, 3)
    : location.slice(0, 3).map((part) => part[0]).join(''));
}

export function nextDoorNumber(references, prefix, minimum = 1) {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}(\\d{3,})$`);
  return (references || []).reduce((next, row) => {
    const match = pattern.exec(String(row.ref_int || '').toUpperCase());
    return match ? Math.max(next, Number(match[1]) + 1) : next;
  }, Math.max(1, Number(minimum) || 1));
}

export function formatDoorCode(prefix, number) {
  return `${prefix}${String(number).padStart(3, '0')}`;
}

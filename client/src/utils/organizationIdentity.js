export function organizationIdentity(org) {
  if (!org) return '';
  const legal = String(org.razon_social || org.name || org.org_name || '').trim();
  const commercial = String(org.name || org.org_name || '').trim();
  const ruc = String(org.ruc || org.tax_id || '').trim();
  return [legal, commercial && commercial.toLocaleLowerCase('es') !== legal.toLocaleLowerCase('es') ? commercial : '', ruc].filter(Boolean).join(' · ');
}

export function organizationNames(org) {
  if (!org) return '';
  const legal = String(org.razon_social || org.org_razon_social || org.name || org.org_name || '').trim();
  const commercial = String(org.name || org.org_name || '').trim();
  return [legal, commercial && commercial.toLocaleLowerCase('es') !== legal.toLocaleLowerCase('es') ? commercial : ''].filter(Boolean).join(' · ');
}

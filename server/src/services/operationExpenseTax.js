export function taxModeFromExpenseItems({ gravado10 = 0, gravado5 = 0, exento = 0 }) {
  const buckets = [gravado10, gravado5, exento].filter((amount) => Number(amount) > 0).length;
  if (buckets > 1) return 'mixto';
  if (Number(gravado10) > 0) return 'solo10';
  if (Number(gravado5) > 0) return 'solo5';
  return 'exento';
}

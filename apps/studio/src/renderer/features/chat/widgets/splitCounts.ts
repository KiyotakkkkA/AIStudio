export function splitCounts(total: number, [a, b]: [number, number]): [number, number, number] {
  const first = Math.round((total * a) / 100);
  const combined = Math.round((total * (a + b)) / 100);
  return [first, combined - first, total - combined];
}

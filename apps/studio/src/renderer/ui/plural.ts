export function plural(count: number, one: string, few: string, many: string): string {
  const tail = count % 100;
  const last = count % 10;
  if (tail >= 11 && tail <= 14) return `${String(count)} ${many}`;
  if (last === 1) return `${String(count)} ${one}`;
  if (last >= 2 && last <= 4) return `${String(count)} ${few}`;
  return `${String(count)} ${many}`;
}

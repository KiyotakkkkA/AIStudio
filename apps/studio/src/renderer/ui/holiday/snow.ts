// Heights are in CSS pixels. Normalized buckets keep the drift intact when a panel opens.
const BUCKETS = 80;
export const MAX_DEPTH = 14;

export function freshSnow() {
  return Array.from(
    { length: BUCKETS + 1 },
    (_, i) => 1.8 + Math.cos(i * 0.47) + Math.sin(i * 0.8) * 0.6,
  );
}

export function settleSnow(depth: number[], position: number, amount: number) {
  const center = position * BUCKETS;
  for (let i = Math.max(0, Math.ceil(center - 3)); i <= Math.min(BUCKETS, center + 3); i++) {
    const weight = 1 - ((center - i) / 3) ** 2;
    const limit = MAX_DEPTH - 2 + Math.sin(i * 0.39) + Math.cos(i * 0.87);
    depth[i] = Math.min(limit, (depth[i] ?? 0) + amount * weight * weight);
  }
}

export function sweepSnow(
  depth: number[],
  from: number,
  to: number,
  radius: number,
  scatter: (position: number, height: number) => void,
) {
  for (let i = 0; i <= BUCKETS; i++) {
    const x = i / BUCKETS;
    const distance = Math.max(0, Math.min(from, to) - x, x - Math.max(from, to));
    const height = depth[i] ?? 0;
    if (distance >= radius || height === 0) continue;
    const remaining = height * (distance / radius) ** 2;
    if (height - remaining > 1) scatter(x, height);
    depth[i] = remaining;
  }
}

export function snowHeight(depth: number[], position: number) {
  const index = Math.max(0, Math.min(1, position)) * BUCKETS;
  const left = Math.floor(index);
  const fraction = index - left;
  return (depth[left] ?? 0) * (1 - fraction) + (depth[left + 1] ?? 0) * fraction;
}

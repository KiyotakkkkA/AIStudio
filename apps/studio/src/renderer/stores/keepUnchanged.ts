import { compareStructural } from "mobx";

export function keepUnchanged<T extends { readonly id: string }>(
  current: readonly T[],
  next: readonly T[],
): T[] {
  const known = new Map(current.map((item) => [item.id, item]));
  return next.map((item) => {
    const previous = known.get(item.id);
    return previous !== undefined && compareStructural(previous, item) ? previous : item;
  });
}

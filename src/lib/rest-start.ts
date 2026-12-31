/** Start rest only when the checked set is not the final set row of that exercise. */
export function shouldStartRestTimer(sets: { key: string }[], setKey: string): boolean {
  if (sets.length === 0) return false;
  return sets[sets.length - 1]?.key !== setKey;
}

/**
 * Generates collision-resistant local IDs without relying on native UUID modules.
 */
export function createId(prefix = 'id'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${ts}_${rand}${rand2}`;
}

// Pure game rules: no DOM, no AR. A tree only changes during outdoor sessions.
export const SUN_MINUTES = 0.5; // 30 seconds for now (was 10)
export const FULL_WATER = 100;
export const dayKey = (t) => new Date(t).toLocaleDateString('sv');
export const newTree = () => ({ sunDays: 0, lastSunDay: '', water: 0, waterDay: '', today: 0, dry: 0 });

export function water(tree, amount, now, cap = FULL_WATER) {
  const today = tree.waterDay === dayKey(now) ? tree.today : 0;
  const used = Math.max(0, Math.min(amount, cap - today));
  return { ...tree, waterDay: dayKey(now), today: today + used, water: tree.water + used, dry: used ? 0 : tree.dry };
}

// One sunny break per day counts.
export function finishSession(tree, now) {
  if (tree.lastSunDay === dayKey(now)) return tree;
  return { ...tree, lastSunDay: dayKey(now), sunDays: tree.sunDays + 1, dry: tree.waterDay === dayKey(now) ? 0 : tree.dry + 1 };
}

export const sunDone = (startedAt, now, minutes = SUN_MINUTES) => now - startedAt >= minutes * 6e4;

export function describe(tree, now) {
  const points = tree.sunDays + tree.water / FULL_WATER; // a fully watered day counts like a sunny break
  return {
    size: Math.min(1, 0.25 + points / 20),
    stage: points < 3 ? 'Sapling' : points < 8 ? 'Young tree' : points < 15 ? 'Tree' : 'Grown tree',
    thirsty: tree.dry >= 3,
    today: tree.waterDay === dayKey(now) ? Math.round(tree.today) : 0,
  };
}

export function season(date, latitude = 50) {
  let m = date.getMonth();
  if (latitude < 0) m = (m + 6) % 12;
  return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
}

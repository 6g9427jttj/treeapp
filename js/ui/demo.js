// Growth demo (?demo): set the tree's age, season and mood by hand. Nothing is saved.
import { newTree } from '../game/growth.js';

export const DEMO_DAYS = 15; // sunny days until the tree is full size

export function createDemo(panel, onChange) {
  const $ = (name) => panel.querySelector(`[name=${name}]`);
  let timer;
  const stop = () => { clearInterval(timer); timer = undefined; $('play').textContent = 'Play growth'; };
  $('days').max = DEMO_DAYS;
  $('days').oninput = () => { stop(); onChange(); };
  $('season').onchange = $('thirsty').onchange = $('snow').onchange = onChange;
  $('play').onclick = () => {
    if (timer) return stop();
    if (Number($('days').value) >= DEMO_DAYS) $('days').value = 0;
    onChange();
    $('play').textContent = 'Pause';
    timer = setInterval(() => {
      $('days').value = Number($('days').value) + 1;
      onChange();
      if (Number($('days').value) >= DEMO_DAYS) stop();
    }, 900);
  };
  panel.hidden = false;
  return {
    tree: () => ({ ...newTree(), sunDays: Number($('days').value), dry: $('thirsty').checked ? 3 : 0 }),
    days: () => Number($('days').value),
    season: () => $('season').value,
    snowing: () => $('snow').checked,
  };
}

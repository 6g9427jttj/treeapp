import { newTree, water, finishSession, sunDone, describe, dayKey, SUN_MINUTES, FULL_WATER } from './game/growth.js';
import { season } from './game/season.js';
import { loadTree, saveTree, put, get } from './data/store.js';
import { localWeather, weatherOn, setWeatherOn } from './data/weather.js';
import { openCamera, resumeCamera, capture } from './ar/camera.js';
import { showGallery } from './ui/gallery.js';
import { createDemo } from './ui/demo.js';

const $ = (id) => document.getElementById(id);
// Add ?test to the address for a 6 second session and no daily water limit.
const params = new URLSearchParams(location.search);
const testing = params.has('test');
// ?demo shows growth controls. It never reads or changes the real tree.
const demoing = params.has('demo');
const minutes = testing ? 0.1 : SUN_MINUTES;
let tree = (!demoing && loadTree()) || newTree();
const keep = () => { if (!demoing) saveTree(tree); };
const BIRD_HINT = 'A bird came to visit. Tap it to pet it.';
const NO_WEATHER = { snowing: false, latitude: 50 }; // northern seasons, no snow
let ar, portal, watering = false, mode = 'closed', weather = NO_WEATHER;

function show(next) {
  mode = next;
  $('start').hidden = mode !== 'closed';
  $('place').hidden = !['new', 'portal'].includes(mode);
  $('place').textContent = mode === 'portal' ? 'Open portal' : 'Plant here';
  $('elsewhere').hidden = mode !== 'portal';
  $('ghost').hidden = mode !== 'portal';
  $('pack').hidden = mode !== 'outside' || demoing;
  $('water').hidden = mode !== 'outside';
  if (mode !== 'outside') setWatering(false, mode === 'packing');
  ar?.setTracking(mode !== 'closed' && mode !== 'packing');
  tick();
}

function setWatering(on, instant = false) {
  watering = on;
  ar?.setWatering(on, instant);
  $('water').textContent = on ? 'Stop watering' : 'Water';
  $('water').setAttribute('aria-pressed', String(on));
}

function tick() {
  if (mode === 'closed' || mode === 'packing') return;
  const state = describe(tree, Date.now());
  ar.update(state, demo?.season() ?? season(new Date(), weather.latitude), demo?.snowing() ?? weather.snowing);
  if (demo) {
    $('status').textContent = mode === 'new' ? 'Demo: aim at the ground and plant.' : `Demo · ${state.stage} · day ${demo.days()}`;
    if (mode === 'outside' && ar.birdWaiting()) $('status').textContent = BIRD_HINT;
    return;
  }
  if (mode === 'new') $('status').textContent = 'Outside? Aim at the ground and plant your tree.';
  if (mode === 'portal') $('status').textContent = 'Stand where you took this photo, line it up, then open the portal.';
  if (mode !== 'outside') return;
  const done = sunDone(tree.session, Date.now(), minutes);
  const left = Math.max(0, Math.ceil((tree.session + minutes * 6e4 - Date.now()) / 1000));
  $('pack').disabled = !done;
  $('status').textContent = done
    ? 'Sun soaked up. Step back until you see the tree and its surroundings.'
    : `${state.stage} · sun ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · water ${state.today}/${FULL_WATER}${state.today >= FULL_WATER ? ' (full for today)' : ''}. Tap Water, tilt the phone and pour on the tree.`;
  if (ar.birdWaiting()) $('status').textContent = BIRD_HINT;
}

function plantHere() {
  ar.plant();
  tree.session ??= Date.now();
  keep();
  show('outside');
}

$('start').onclick = async () => {
  try {
    // iOS only grants motion access directly from a tap.
    const E = window.DeviceOrientationEvent;
    if (E?.requestPermission && await E.requestPermission() !== 'granted') throw new Error('motion');
    await openCamera($('cam'));
    const { createScene } = await import('./ar/scene.js');
    ar ??= createScene($('ar'), { video: $('cam'), onHit: () => { tree = water(tree, 0.25, Date.now(), testing ? Infinity : FULL_WATER); keep(); } });
    portal = demoing ? undefined : await get('files', 'portal');
    if (portal) $('ghost').src = portal;
    // A running break (app was closed) skips the portal.
    show(portal && !tree.session ? 'portal' : 'new');
    refreshWeather();
  } catch (e) {
    console.error(e);
    $('status').textContent = 'Allow camera and motion access, then try again.';
  }
};
async function refreshWeather() {
  const found = await localWeather();
  weather = (weatherOn() && found) || NO_WEATHER;
  return found;
}
$('weather').checked = weatherOn();
$('weather').onchange = async () => {
  const on = $('weather').checked;
  setWeatherOn(on);
  $('weather-note').textContent = on ? 'Checking the weather…' : '';
  const found = await refreshWeather(); // asks for location only when switched on
  if (!on || !weatherOn()) return;
  if (found) { $('weather-note').textContent = 'Local weather is on.'; return; }
  setWeatherOn(false);
  $('weather').checked = false;
  $('weather-note').textContent = 'Location is not available. Check that your browser allows it.';
};
$('options').onclick = () => $('settings').showModal();
$('share').onclick = () => $('qr').showModal();
$('qr').addEventListener('close', () => resume());
$('settings').addEventListener('close', () => resume());
$('place').onclick = plantHere;
$('elsewhere').onclick = () => show('new');
$('water').onclick = () => setWatering(!watering);
$('pack').onclick = async () => {
  if (!ar.treeInView()) { $('status').textContent = 'Get the tree into the picture first.'; return; }
  show('packing');
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); // let the can disappear
  try {
    // One clean photo for the portal, one with the tree for the gallery.
    await put('files', 'portal', capture($('cam')));
    await put('photos', dayKey(Date.now()), capture($('cam'), ar.canvas));
  } catch (e) {
    console.error(e);
    show('outside');
    $('status').textContent = 'Could not save the photo. Try again.';
    return;
  }
  tree = finishSession(tree, Date.now());
  delete tree.session;
  saveTree(tree);
  $('status').textContent = 'Hop! Your tree is going into the backpack.';
  await ar.jumpIntoBackpack();
  $('status').textContent = 'Packed. See you on your next break.';
  mode = 'closed';
  show('closed');
  $('cam').srcObject.getTracks().forEach((t) => t.stop());
  $('cam').srcObject = null; // no frozen last frame behind the start button
};
$('album').onclick = () => showGallery($('gallery'), $('shots'), (key) => {
  if (key !== 'portal') return;
  portal = undefined;
  $('ghost').removeAttribute('src');
  if (mode === 'portal') show('new'); // nothing left to line up with
});
const resume = () => { if (!document.hidden) resumeCamera($('cam')).catch((e) => console.error(e)); };
$('gallery').addEventListener('close', resume);
document.addEventListener('visibilitychange', resume);
$('cam').addEventListener('pause', () => setTimeout(resume, 300));
const demo = demoing ? createDemo($('demo'), () => { tree = demo.tree(); tick(); }) : null;
if (demo) {
  tree = demo.tree();
  $('demo-link').href = './';
  $('demo-link').textContent = 'Leave the growth demo';
}
$('call-bird').onclick = () => ar?.callBird();
setInterval(tick, 500);

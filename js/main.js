import { newTree, water, finishSession, sunDone, describe, dayKey, SUN_MINUTES, FULL_WATER } from './game/growth.js';
import { season } from './game/season.js';
import { loadTree, saveTree, put, get } from './data/store.js';
import { localWeather } from './data/weather.js';
import { openCamera, capture } from './ar/camera.js';
import { showGallery } from './ui/gallery.js';

const $ = (id) => document.getElementById(id);
// Add ?test to the address for a 6 second session.
const minutes = new URLSearchParams(location.search).has('test') ? 0.1 : SUN_MINUTES;
let tree = loadTree() || newTree();
let ar, portal, mode = 'closed', weather = { snowing: false, latitude: 50 };

function show(next) {
  mode = next;
  $('start').hidden = mode !== 'closed';
  $('place').hidden = !['new', 'portal'].includes(mode);
  $('place').textContent = mode === 'portal' ? 'Open portal' : 'Plant here';
  $('elsewhere').hidden = mode !== 'portal';
  $('ghost').hidden = mode !== 'portal';
  $('pack').hidden = mode !== 'outside';
  tick();
}

function tick() {
  if (mode === 'closed' || mode === 'packing') return;
  const state = describe(tree, Date.now());
  ar.update(state, season(new Date(), weather.latitude), weather.snowing);
  if (mode === 'new') $('status').textContent = 'Outside? Aim at the ground and plant your tree.';
  if (mode === 'portal') $('status').textContent = 'Stand where you took this photo, line it up, then open the portal.';
  if (mode !== 'outside') return;
  const done = sunDone(tree.session, Date.now(), minutes);
  const left = Math.max(0, Math.ceil((tree.session + minutes * 6e4 - Date.now()) / 1000));
  $('pack').disabled = !done;
  $('status').textContent = done
    ? 'Sun soaked up. Step back until you see the tree and its surroundings.'
    : `${state.stage} · sun ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · water ${state.today}/${FULL_WATER}. Roll the phone to pour. Relax, you can put it away.`;
}

function plantHere() {
  ar.plant();
  tree.session ??= Date.now();
  saveTree(tree);
  show('outside');
}

$('start').onclick = async () => {
  try {
    // iOS only grants motion access directly from a tap.
    const E = window.DeviceOrientationEvent;
    if (E?.requestPermission && await E.requestPermission() !== 'granted') throw new Error('motion');
    await openCamera($('cam'));
    const { createScene } = await import('./ar/scene.js');
    ar ??= createScene($('ar'), { onHit: () => { tree = water(tree, 2, Date.now()); saveTree(tree); } });
    portal = await get('files', 'portal');
    if (portal) $('ghost').src = portal;
    // A running break (app was closed) skips the portal.
    show(portal && !tree.session ? 'portal' : 'new');
    localWeather().then((w) => { weather = w; });
  } catch (e) {
    console.error(e);
    $('status').textContent = 'Allow camera and motion access, then try again.';
  }
};
$('place').onclick = plantHere;
$('elsewhere').onclick = () => show('new');
$('pack').onclick = async () => {
  if (!ar.treeInView()) { $('status').textContent = 'Get the tree into the picture first.'; return; }
  show('packing');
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
};
$('album').onclick = () => showGallery($('gallery'), $('shots'));
setInterval(tick, 500);
setInterval(() => { if (mode === 'outside') ar.pour(); }, 80);

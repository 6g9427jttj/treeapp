import * as THREE from 'three';
import { createTracker } from './tracker.js';
import { createTree } from './tree.js';
import { createCan } from './can.js';
import { createGround, softDot } from './ground.js';
import { createBird } from './bird.js';
// Orientation from the phone sensors, position (including height) from the ground tracker (tracker.js).
// The tree is pinned to a point on the ground. Turning the phone or walking around it
// moves it in the picture like a real object. A surface tracker (WebXR) can replace this file.

const mat = (color) => new THREE.MeshLambertMaterial({ color });
const rad = THREE.MathUtils.degToRad, deg = THREE.MathUtils.radToDeg;

const HEIGHT = 1.4;          // typical height of a held phone, in metres
// Field of view of the long side of a phone's main camera. Tune with ?fov=70 in the address.
const params = new URLSearchParams(location.search);
const LONG_SIDE_FOV = Number(params.get('fov')) || 67;
// The picture on screen is a little older than the sensor reading. Tune with ?lag=80.
const LATENCY_MS = params.has('lag') ? Number(params.get('lag')) : 50;

const GRAVITY = 7, SPOUT_SPEED = 4.2, DROPS_PER_SECOND = 45, POOL = 90;

export function createScene(container, { onHit, video }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 50);
  camera.position.y = HEIGHT;
  scene.add(camera); // the watering can is a child of the camera
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 2.2));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
  sun.position.set(1.5, 3, 1);
  scene.add(sun);

  // Match the virtual lens to the real one, including the crop that object-fit: cover makes.
  let tanV = Math.tan(rad(30));
  function fitLens() {
    const vw = video?.videoWidth || video?.width, vh = video?.videoHeight || video?.height;
    if (vw && vh) {
      const tanLong = Math.tan(rad(LONG_SIDE_FOV / 2));
      const tanVideo = vh >= vw ? tanLong : tanLong * vh / vw; // vertical half-extent of the whole video
      const k = Math.max(innerWidth / vw, innerHeight / vh);
      tanV = tanVideo * (innerHeight / k) / vh;                // the part of it that is visible
    }
    camera.fov = deg(2 * Math.atan(tanV));
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  fitLens();
  addEventListener('resize', () => { fitLens(); renderer.setSize(innerWidth, innerHeight); });

  // Sensor readings are kept for a moment, so the picture and the tree can use the same instant.
  const samples = [];
  addEventListener('deviceorientation', (e) => {
    if (e.beta === null) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(e.beta), rad(e.alpha), -rad(e.gamma), 'YXZ'));
    q.multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rad(screen.orientation?.angle || 0)));
    samples.push({ t: performance.now(), q });
    if (samples.length > 40) samples.shift();
  });
  function orientationAt(t, out) {
    if (!samples.length) return;
    const i = samples.findIndex((s) => s.t >= t);
    if (i === -1) out.copy(samples.at(-1).q);
    else if (i === 0) out.copy(samples[0].q);
    else {
      const a = samples[i - 1], b = samples[i];
      out.copy(a.q).slerp(b.q, (t - a.t) / (b.t - a.t || 1));
    }
  }

  const tracker = createTracker({ height: HEIGHT });
  let tracking = false, lastTrack = 0;

  const world = new THREE.Group(); // sits on the ground where the tree is planted
  scene.add(world);
  let planted = false, size = 1, shown = 1, pulse = 0, jump = null;

  // Where the middle of the screen meets the ground, kept 1 to 4 m away.
  function aimPoint() {
    const d = camera.getWorldDirection(new THREE.Vector3());
    const flat = Math.hypot(d.x, d.z) || 1;
    const dist = Math.max(1, Math.min(4, d.y < -0.05 ? camera.position.y * flat / -d.y : 4));
    return new THREE.Vector3(camera.position.x + d.x / flat * dist, 0, camera.position.z + d.z / flat * dist);
  }

  const model = createTree();
  const tree = model.group;
  tree.visible = false;
  world.add(tree);
  const soil = createGround();
  const ground = soil.group; // stays down when the tree hops into the backpack
  ground.visible = false;
  world.add(ground);
  let growth = 0, grown = 0; // where the shape is heading, and where it is now

  // One bird comes to visit a while after each planting.
  const bird = createBird();
  scene.add(bird.group);
  let birdIn = Infinity;
  function callBird() {
    if (!planted || bird.state !== 'away') return;
    birdIn = Infinity;
    // Land beside the tree, a little towards the viewer, so the trunk does not hide it.
    const toViewer = new THREE.Vector3(camera.position.x - world.position.x, 0, camera.position.z - world.position.z).normalize();
    const side = toViewer.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad(55));
    bird.arrive(world.position.clone().addScaledVector(side, 0.2 * shown + 0.22), side);
  }
  // A tap near the bird pets it. The target is generous, as the bird is small.
  const onScreen = new THREE.Vector3();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (bird.state !== 'waiting') return;
    camera.updateMatrixWorld();
    onScreen.copy(bird.group.position).setY(0.09).project(camera);
    if (onScreen.z > 1) return;
    const x = (onScreen.x + 1) / 2 * innerWidth, y = (1 - onScreen.y) / 2 * innerHeight;
    if (Math.hypot(e.clientX - x, e.clientY - y) < 60) bird.pet();
  });

  // Watering can: only its front shows, at the bottom of the screen, while watering is on.
  const { group: can, spout, muzzle } = createCan();
  can.visible = false;
  can.scale.setScalar(0.8);
  camera.add(can);
  let watering = false, canOpen = 0, emit = 0;

  // Drops live in the world, so they fall to the ground whichever way you look.
  const dropGeo = new THREE.SphereGeometry(0.016, 8, 8).scale(1, 2, 1); // long, along the way it falls
  const dropMat = new THREE.MeshStandardMaterial({ color: 0x8fd4ff, emissive: 0x1d6fb8, roughness: 0.15, transparent: true, opacity: 0.8 });
  const up = new THREE.Vector3(0, 1, 0), heading = new THREE.Vector3();
  const drops = Array.from({ length: POOL }, () => {
    const mesh = new THREE.Mesh(dropGeo, dropMat);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, vel: new THREE.Vector3(), age: 0, live: false };
  });
  const muzzleAt = new THREE.Vector3(), spoutDir = new THREE.Vector3();
  const free = (d) => { d.live = d.mesh.visible = false; };

  const snow = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: softDot('255,255,255'), size: 0.035, transparent: true, depthWrite: false }));
  const flakes = Float32Array.from({ length: 900 }, (_, i) => i % 3 === 1 ? Math.random() * 1.4 : Math.random() * 1.4 - 0.7);
  snow.geometry.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  snow.visible = false;
  world.add(snow);

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = performance.now();

    // Pose: orientation from the sensors (as of when the picture was taken), position from the tracker.
    orientationAt(now - LATENCY_MS, camera.quaternion);
    const follow = Math.min(1, dt * 30); // x, y (height) and z all follow the tracker
    camera.position.x += (tracker.pos.x - camera.position.x) * follow;
    camera.position.y += (tracker.pos.y - camera.position.y) * follow;
    camera.position.z += (tracker.pos.z - camera.position.z) * follow;
    camera.updateMatrixWorld(true);
    if (tracking && video && now - lastTrack > 66) {
      lastTrack = now;
      tracker.update(video, camera.matrixWorld.elements, tanV);
    }

    // Watering can slides in and tips forward.
    canOpen += ((watering ? 1 : 0) - canOpen) * Math.min(1, dt * 9);
    can.visible = canOpen > 0.02;
    can.position.set(0.1, -0.38 - (1 - canOpen) * 0.45, -0.6);
    can.rotation.x = -0.35 * canOpen;
    if (watering) {
      camera.updateMatrixWorld(true);
      muzzle.getWorldPosition(muzzleAt);
      spoutDir.set(0, 1, 0).transformDirection(spout.matrixWorld);
      // Tipped up too far, nothing comes out. Tipped down, it pours freely.
      const flow = THREE.MathUtils.clamp((60 - deg(Math.asin(spoutDir.y))) / 45, 0, 1);
      emit += dt * DROPS_PER_SECOND * flow * canOpen;
      for (; emit >= 1; emit--) {
        const d = drops.find((x) => !x.live);
        if (!d) { emit = 0; break; }
        d.live = d.mesh.visible = true;
        d.age = 0;
        d.mesh.position.copy(muzzleAt).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.04));
        d.vel.copy(spoutDir).multiplyScalar(SPOUT_SPEED * (0.8 + Math.random() * 0.4));
        d.vel.x += (Math.random() - 0.5) * 0.3; d.vel.z += (Math.random() - 0.5) * 0.3;
      }
    }
    for (const d of drops) {
      if (!d.live) continue;
      d.age += dt;
      d.vel.y -= GRAVITY * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.quaternion.setFromUnitVectors(up, heading.copy(d.vel).normalize());
      const p = d.mesh.position;
      if (p.y <= 0 || d.age > 3) { free(d); continue; }
      // The tree is a trunk with a wider crown on top.
      const h = Math.hypot(p.x - world.position.x, p.z - world.position.z);
      const reach = (p.y > 0.3 * shown ? 0.3 : 0.1) * shown + 0.05;
      if (tree.visible && p.y < 0.88 * shown && h < reach) {
        free(d);
        pulse = Math.min(1, pulse + 0.3);
        onHit();
      }
    }

    if (snow.visible) {
      for (let i = 1; i < flakes.length; i += 3) flakes[i] = (flakes[i] - 0.25 * dt + 1.4) % 1.4;
      snow.geometry.attributes.position.needsUpdate = true;
    }
    // The tree grows smoothly and gives a little bounce for every drop it drinks.
    pulse = Math.max(0, pulse - dt * 4);
    shown += (size - shown) * Math.min(1, dt * 3);
    grown += (growth - grown) * Math.min(1, dt * 3);
    model.setGrowth(grown);
    if (!jump) tree.scale.setScalar(shown * (1 + 0.08 * pulse));
    if (jump) { // hop up, spin and shrink into the backpack
      jump.t = Math.min(1, jump.t + dt / 1.2);
      const t = jump.t;
      tree.position.set(0, Math.sin(t * Math.PI) * 0.8, 0);
      tree.rotation.y = t * 12;
      tree.scale.setScalar(shown * (1 - t * t));
      if (t === 1) { planted = tree.visible = false; tree.rotation.y = 0; tree.position.y = 0; jump.done(); jump = null; }
    }
    ground.visible = planted;
    if (planted && !jump && (birdIn -= dt) <= 0) callBird();
    bird.update(dt, camera.position);
    renderer.render(scene, camera);
  });

  return {
    canvas: renderer.domElement,
    camera, // exposed for tests
    plant() { world.position.copy(aimPoint()); planted = tree.visible = true; shown = size; grown = growth; model.setGrowth(growth); tree.scale.setScalar(size); bird.reset(); birdIn = 8 + Math.random() * 7; },
    hide() { planted = tree.visible = false; bird.reset(); },
    callBird,
    birdWaiting: () => bird.state === 'waiting',
    jumpIntoBackpack: () => new Promise((done) => { bird.leave(camera.position); jump = { t: 0, done }; }),
    // Follow the ground while the camera is on. The position starts from zero each time.
    setTracking(on) {
      if (on && !tracking) { tracker.reset(); camera.position.set(0, HEIGHT, 0); }
      tracking = on;
    },
    setWatering(on, instant = false) {
      watering = on;
      if (!on) emit = 0;
      if (instant) { canOpen = 0; can.visible = false; drops.forEach(free); }
    },
    // True when the tree is inside the picture.
    treeInView() {
      camera.updateMatrixWorld();
      const p = world.position.clone().setY(0.4 * size).project(camera);
      return p.z < 1 && Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.8;
    },
    update(state, seasonName, snowing) {
      snow.visible = snowing && planted;
      size = state.size * 1.5;
      growth = (state.size - 0.25) / 0.75; // describe() starts a sapling at 0.25
      if (!planted) { shown = size; grown = growth; }
      model.setLook(seasonName, state.thirsty);
      soil.setSeason(seasonName);
    },
  };
}

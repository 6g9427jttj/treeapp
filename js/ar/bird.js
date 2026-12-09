// A visiting robin: flies in, waits beside the tree, and flies off after being petted.
// All positions are in world metres, on the same ground as the tree. The bird faces +z.
import * as THREE from 'three';
import { softDot } from './ground.js';

const FLY_IN = 3.2, PETTED = 1.8, FLY_OFF = 4.5; // seconds

function heartSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ff5c8a';
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(-8, 28, 12, 0, 32, 20);
  g.bezierCurveTo(52, 0, 72, 28, 32, 56);
  g.fill();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.setScalar(0.09);
  return sprite;
}

function build() {
  const bird = new THREE.Group();
  const colour = (c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
  const brown = colour(0x7a5c43), dark = colour(0x4d3a2b), red = colour(0xe2662f), pale = colour(0xe9ddc8), black = colour(0x111111);
  const ball = new THREE.SphereGeometry(1, 20, 14), cone = new THREE.ConeGeometry(1, 1, 10);
  const add = (parent, geo, material, [x, y, z], [sx, sy, sz]) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  };

  add(bird, ball, brown, [0, 0.085, -0.005], [0.048, 0.047, 0.068]); // back
  add(bird, ball, red, [0, 0.082, 0.018], [0.043, 0.043, 0.05]);     // breast
  add(bird, ball, pale, [0, 0.063, -0.005], [0.038, 0.027, 0.052]);  // belly
  add(bird, cone, dark, [0, 0.092, -0.09], [0.022, 0.08, 0.007]).rotation.x = -1.35; // tail

  const head = new THREE.Group();
  head.position.set(0, 0.13, 0.043);
  bird.add(head);
  add(head, ball, brown, [0, 0, 0], [0.033, 0.032, 0.033]);
  add(head, ball, red, [0, -0.01, 0.012], [0.027, 0.023, 0.025]);
  add(head, cone, colour(0xe8b23a), [0, 0, 0.042], [0.009, 0.026, 0.009]).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) add(head, ball, black, [side * 0.026, 0.008, 0.016], [0.006, 0.006, 0.006]);

  for (const side of [-1, 1]) add(bird, new THREE.CylinderGeometry(0.003, 0.003, 0.045, 6), dark, [side * 0.017, 0.022, 0], [1, 1, 1]);

  // Wings turn at the shoulder.
  const wings = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.042, 0.1, 0);
    add(pivot, ball, dark, [side * 0.058, 0, -0.012], [0.064, 0.007, 0.036]);
    bird.add(pivot);
    return { pivot, side };
  });
  return { bird, head, wings };
}

export function createBird() {
  const { bird, head, wings } = build();
  const group = new THREE.Group();
  const model = new THREE.Group(); // wiggles and bobs inside the group that travels
  model.add(bird);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: softDot('0,0,0', 0.5), transparent: true, depthWrite: false }));
  const heart = heartSprite();
  group.add(model, shadow, heart);

  let state = 'away', t = 0, path = null;
  const spot = new THREE.Vector3(), far = new THREE.Vector3();
  const flat = (x, z) => new THREE.Vector3(x, 0, z).normalize();
  const set = (next) => { state = next; t = 0; };
  const flap = (angle) => wings.forEach((w) => { w.pivot.rotation.set(0, 0, w.side * angle, 'YZX'); w.pivot.position.y = 0.1; w.pivot.scale.setScalar(1); });
  // Folded wings lie back along the body.
  const fold = () => wings.forEach((w) => { w.pivot.rotation.set(1.4, w.side * 1.5, -w.side * 0.22, 'YZX'); w.pivot.position.y = 0.082; w.pivot.scale.setScalar(0.6); });
  const face = (dx, dz) => { group.rotation.y = Math.atan2(dx, dz); };
  const reset = () => { set('away'); group.visible = false; };
  reset();

  return {
    group,
    reset,
    get state() { return state; },
    // Fly in and land at `at`, coming from the side `side` points to.
    arrive(at, side) {
      spot.copy(at);
      far.copy(at).addScaledVector(flat(side.x, side.z), 2.2).setY(1.7);
      path = new THREE.QuadraticBezierCurve3(far.clone(), at.clone().lerp(far, 0.3).setY(0.9), spot.clone());
      group.position.copy(far);
      group.visible = true;
      heart.visible = false;
      set('arriving');
    },
    pet() { if (state === 'waiting') set('petted'); },
    // Calmly take off, away from the viewer.
    leave(viewer) {
      if (state === 'away' || state === 'leaving') return;
      const from = group.position.clone();
      const away = viewer ? flat(from.x - viewer.x, from.z - viewer.z) : flat(1, -1);
      const end = from.clone().addScaledVector(away, 3.5).setY(2.6);
      path = new THREE.QuadraticBezierCurve3(from, from.clone().addScaledVector(away, 0.6).setY(0.9), end);
      heart.visible = false;
      set('leaving');
    },
    update(dt, viewer) {
      if (state === 'away') return;
      t += dt;
      model.position.y = 0;
      model.rotation.set(0, 0, 0);
      head.rotation.set(0, 0, 0);
      if (state === 'arriving' || state === 'leaving') {
        const k = Math.min(1, t / (state === 'arriving' ? FLY_IN : FLY_OFF));
        const along = state === 'arriving' ? 1 - (1 - k) ** 2 : k * k; // slow to land, gentle take-off
        path.getPoint(along, group.position);
        const heading = path.getTangent(Math.min(0.999, along));
        face(heading.x, heading.z);
        flap(0.15 + Math.sin(t * 22) * 0.8);
        model.scale.setScalar(state === 'leaving' ? 1 - Math.max(0, k - 0.8) * 5 : 1);
        if (k === 1) {
          if (state === 'arriving') set('waiting');
          else reset();
        }
      } else {
        model.scale.setScalar(1);
        fold();
        face(viewer.x - spot.x, viewer.z - spot.z);
        if (state === 'waiting') { // looks around, hops now and then, pecks at the ground
          head.rotation.y = Math.sin(t * 1.3) * Math.sin(t * 0.7) * 0.9;
          const beat = t % 5;
          if (beat < 0.35) model.position.y = Math.sin(beat / 0.35 * Math.PI) * 0.03;
          if (beat > 2.6 && beat < 3.4) model.rotation.x = Math.abs(Math.sin((beat - 2.6) * Math.PI * 2.5)) * 0.45;
        } else { // petted: a happy wiggle under a rising heart
          model.rotation.z = Math.sin(t * 9) * 0.14;
          head.rotation.x = -0.25;
          heart.visible = true;
          heart.position.set(0, 0.2 + t * 0.1, 0);
          heart.material.opacity = Math.min(1, (PETTED - t) * 2);
          if (t >= PETTED) this.leave(viewer);
        }
      }
      shadow.position.y = 0.006 - group.position.y; // stays on the ground below the bird
      shadow.material.opacity = Math.max(0, 1 - group.position.y);
    },
  };
}

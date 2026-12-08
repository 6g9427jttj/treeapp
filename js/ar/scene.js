import * as THREE from 'three';
// Orientation-only AR: the tree stays in its direction while you turn the phone.
// It does not follow you when you walk. A surface tracker can replace this file.

const LEAVES = { spring: 0xf4a6c6, summer: 0x3f9b46, autumn: 0xd9782d, winter: 0xcfd8d2 };
const mat = (color) => new THREE.MeshLambertMaterial({ color });

export function createScene(container, { onHit }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 50);
  camera.position.y = 1.4; // typical height of a held phone, in metres
  camera.rotation.x = -0.5;
  scene.add(camera); // water drops are children of the camera, so they fall down the screen
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 2.5));
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
  addEventListener('deviceorientation', (e) => {
    if (e.beta === null) return;
    const rad = THREE.MathUtils.degToRad;
    camera.quaternion.setFromEuler(new THREE.Euler(rad(e.beta), rad(e.alpha), -rad(e.gamma), 'YXZ'));
    camera.quaternion.multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2));
    camera.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rad(screen.orientation?.angle || 0)));
  });
  const world = new THREE.Group();
  scene.add(world);
  let planted = false, size = 1, jump = null;

  // Where the middle of the screen meets the ground, kept 1 to 4 m away.
  function aimPoint() {
    const d = camera.getWorldDirection(new THREE.Vector3());
    const flat = Math.hypot(d.x, d.z) || 1;
    const dist = Math.max(1, Math.min(4, d.y < -0.05 ? 1.4 * flat / -d.y : 4));
    return new THREE.Vector3(d.x / flat * dist, 0, d.z / flat * dist);
  }

  const tree = new THREE.Group();
  const leafMat = mat(LEAVES.summer);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.5, 8), mat(0x7a5232));
  trunk.position.y = 0.25;
  const crown = new THREE.Group();
  for (const [x, y, z, r] of [[0,.62,0,.24],[.17,.52,0,.16],[-.16,.54,.06,.17],[0,.52,-.17,.15]]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMat);
    m.position.set(x, y, z);
    crown.add(m);
  }
  tree.add(trunk, crown);
  tree.visible = false;
  world.add(tree);

  const dropGeo = new THREE.SphereGeometry(0.015, 6, 6), dropMat = mat(0x4fb4ff);
  const drops = [], treeAt = new THREE.Vector3(), dropAt = new THREE.Vector3();
  const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  const snow = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 0.025 }));
  const flakes = Float32Array.from({ length: 900 }, (_, i) => i % 3 === 1 ? Math.random() * 1.4 : Math.random() * 1.4 - 0.7);
  snow.geometry.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  snow.visible = false;
  world.add(snow);

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      // Fall down the screen; speed scales with depth so it looks the same near and far.
      d.mesh.position.y -= (0.8 + 4 * d.age) * d.depth * dt;
      d.mesh.getWorldPosition(dropAt);
      treeAt.copy(world.position).setY(0.4 * size);
      const hit = tree.visible && dropAt.distanceTo(treeAt) < 0.3 * size + 0.15;
      if (hit) onHit();
      if (hit || d.age > 3) { camera.remove(d.mesh); drops.splice(i, 1); }
    }
    if (snow.visible) {
      for (let i = 1; i < flakes.length; i += 3) flakes[i] = (flakes[i] - 0.25 * dt + 1.4) % 1.4;
      snow.geometry.attributes.position.needsUpdate = true;
    }
    if (jump) { // hop up, spin and shrink into the backpack
      jump.t = Math.min(1, jump.t + dt / 1.2);
      const t = jump.t;
      tree.position.set(0, Math.sin(t * Math.PI) * 0.8, 0);
      tree.rotation.y = t * 12;
      tree.scale.setScalar(size * (1 - t * t));
      if (t === 1) { planted = tree.visible = false; tree.rotation.y = 0; tree.position.y = 0; jump.done(); jump = null; }
    }
    renderer.render(scene, camera);
  });

  return {
    canvas: renderer.domElement,
    plant() { world.position.copy(aimPoint()); planted = tree.visible = true; tree.scale.setScalar(size); },
    hide() { planted = tree.visible = false; },
    jumpIntoBackpack: () => new Promise((done) => { jump = { t: 0, done }; }),
    // True when the tree is inside the picture.
    treeInView() {
      camera.updateMatrixWorld();
      const p = world.position.clone().setY(0.4 * size).project(camera);
      return p.z < 1 && Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.8;
    },
    update(state, seasonName, snowing) {
      snow.visible = snowing && planted;
      size = state.size * 1.5;
      if (!jump) tree.scale.setScalar(size);
      crown.scale.y = state.thirsty ? 0.8 : 1;
      leafMat.color.set(state.thirsty ? 0x9a8f45 : LEAVES[seasonName]);
    },
    // Called repeatedly while watering is on. Drops start at the top of the view and fall
    // down the screen. A drop that passes through the tree waters it, so aim the middle at it.
    pour() {
      if (!planted || jump) return;
      camera.updateMatrixWorld();
      const depth = Math.max(0.8, Math.min(8, camera.getWorldPosition(treeAt).distanceTo(world.position)));
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.scale.setScalar(depth); // constant size on screen
      mesh.position.set((Math.random() - 0.5) * 0.2 * depth, TAN_HALF_FOV * depth * 0.95, -depth);
      camera.add(mesh);
      drops.push({ mesh, age: 0, depth });
    },
  };
}

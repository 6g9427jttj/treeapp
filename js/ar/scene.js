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
  const drops = [];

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
      d.v += 2 * dt;
      d.mesh.position.y -= d.v * dt;
      if (d.mesh.position.y <= 0) {
        if (Math.hypot(d.mesh.position.x, d.mesh.position.z) < 0.45) onHit();
        world.remove(d.mesh);
        drops.splice(i, 1);
      }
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
    // Roll the phone like a can; water falls where you aim.
    pour() {
      if (!planted || jump) return;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const roll = THREE.MathUtils.radToDeg(Math.asin(Math.min(1, Math.abs(right.y))));
      if (Math.random() > (roll - 20) / 35) return;
      const at = aimPoint().sub(world.position);
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.position.set(at.x + Math.random() * 0.1 - 0.05, 1.2, at.z + Math.random() * 0.1 - 0.05);
      world.add(mesh);
      drops.push({ mesh, v: 0 });
    },
  };
}

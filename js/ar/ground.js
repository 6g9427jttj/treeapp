// What anchors the tree to the real ground: a soft shadow, a patch of soil and grass tufts.
import * as THREE from 'three';

// A round picture that fades out towards its edge, drawn on a small canvas.
export function softDot(rgb, strength = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, `rgba(${rgb},${strength})`);
  fade.addColorStop(0.55, `rgba(${rgb},${strength * 0.7})`);
  fade.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createGround() {
  const group = new THREE.Group();
  const disc = (radius, texture, y) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };
  disc(0.42, softDot('0,0,0', 0.5), 0.002);
  disc(0.13, softDot('62,42,26', 0.95), 0.004);

  const blade = new THREE.ConeGeometry(0.006, 1, 3).translate(0, 0.5, 0);
  const grass = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial(), 110);
  const o = new THREE.Object3D(), colour = new THREE.Color();
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < grass.count; i++) {
    const a = rand() * Math.PI * 2, r = 0.08 + rand() * rand() * 0.17;
    o.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    o.rotation.set((rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9);
    o.scale.set(1, 0.025 + rand() * 0.045, 1);
    o.updateMatrix();
    grass.setMatrixAt(i, o.matrix);
    grass.setColorAt(i, colour.setHSL(0.24 + rand() * 0.07, 0.5, 0.25 + rand() * 0.18));
  }
  group.add(grass);

  // Fallen leaves in autumn, petals in spring.
  const leaf = new THREE.CircleGeometry(1, 6).rotateX(-Math.PI / 2).scale(0.55, 1, 1);
  const litter = new THREE.InstancedMesh(leaf, new THREE.MeshLambertMaterial(), 70);
  for (let i = 0; i < litter.count; i++) {
    const a = rand() * Math.PI * 2, r = 0.06 + Math.sqrt(rand()) * 0.3;
    o.position.set(Math.cos(a) * r, 0.006 + rand() * 0.004, Math.sin(a) * r);
    o.rotation.set((rand() - 0.5) * 0.4, rand() * 6.3, (rand() - 0.5) * 0.4);
    o.scale.setScalar(0.012 + rand() * 0.01);
    o.updateMatrix();
    litter.setMatrixAt(i, o.matrix);
  }
  group.add(litter);
  const snow = disc(0.28, softDot('240,246,255', 0.4), 0.005); // winter frost

  const LITTER = { spring: [0xfbd0de, 0xfff0f4], autumn: [0xd9782d, 0xb8452a, 0xe3ae35] };
  let shown = '';
  function setSeason(name) {
    if (name === shown) return;
    shown = name;
    snow.visible = name === 'winter';
    litter.visible = name in LITTER;
    if (!litter.visible) return;
    for (let i = 0; i < litter.count; i++) litter.setColorAt(i, colour.set(LITTER[name][i % LITTER[name].length]));
    litter.instanceColor.needsUpdate = true;
  }
  setSeason('summer');
  return { group, setSeason };
}

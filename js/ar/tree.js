// The 3D tree. Built in code (no model files), and always the same shape for the same growth.
// growth runs from 0 (sapling) to 1 (grown): the trunk thickens, branches appear one by one
// and the crown fills out. The overall size is set by scene.js with group.scale.
import * as THREE from 'three';

const LEAVES = {
  spring: [0x8ccf55, 0x6fbb45, 0xa6dc6a],
  summer: [0x3f9b46, 0x2f7d3a, 0x59ad4a],
  autumn: [0xd9782d, 0xb8452a, 0xe3ae35],
  winter: [0xdfe8e4, 0xa9bdb2, 0x71877a],
  thirsty: [0x9a8f45, 0x84763a, 0xb0a55c],
};
const PER_CLUSTER = 55;
const UP = new THREE.Vector3(0, 1, 0);
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Fixed pseudo-random numbers, so the tree does not change shape between visits.
function seeded(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

// Creases a flat leaf along its middle, so it catches the light.
function fold(geo) {
  const at = geo.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, Math.abs(at.getX(i)) * 0.5 - at.getY(i) ** 2 * 0.15);
  geo.computeVertexNormals();
  return geo;
}

// A limb of the given bottom radius; taper is the top radius as a share of it.
function limb(material, radius, taper) {
  const geo = new THREE.CylinderGeometry(taper, 1, 1, 10);
  geo.translate(0, 0.5, 0); // grows from its lower end
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.radius = radius;
  return mesh;
}
function place(mesh, from, to, length = 1, thickness = 1) {
  const dir = to.clone().sub(from);
  mesh.position.copy(from);
  mesh.scale.set(mesh.userData.radius * thickness, dir.length() * length, mesh.userData.radius * thickness);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
}

// Bark: dark furrows running up the trunk.
function barkTexture(rand) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6243';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rand() < 0.6 ? '#5a3c28' : '#a98460';
    g.fillRect(rand() * 128, rand() * 128, 1 + rand() * 3, 8 + rand() * 30);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createTree() {
  const group = new THREE.Group();
  const rand = seeded(7);
  const bark = new THREE.MeshLambertMaterial({ map: barkTexture(seeded(3)) });

  const trunkTop = v(0.015, 0.46, -0.01);
  const trunk = limb(bark, 0.06, 0.55);
  const leader = limb(bark, 0.033, 0.25); // the top shoot
  group.add(trunk, leader);

  // Roots flaring out at the foot.
  const roots = [0, 1, 2, 3, 4].map((i) => {
    const a = i * 1.26 + 0.4, m = limb(bark, 0.026, 0.15);
    group.add(m);
    return { mesh: m, tip: v(Math.cos(a) * 0.11, -0.005, Math.sin(a) * 0.11) };
  });

  // [start height on the trunk, angle around it, reach, tip height, growth at which it appears]
  const branches = [
    [0.36, 0.3, 0.2, 0.56, 0],
    [0.4, 3.5, 0.19, 0.6, 0],
    [0.3, 1.9, 0.23, 0.48, 0.15],
    [0.43, 5.1, 0.2, 0.66, 0.25],
    [0.33, 4.3, 0.24, 0.51, 0.4],
    [0.45, 1.1, 0.17, 0.72, 0.5],
    [0.38, 2.7, 0.23, 0.65, 0.65],
  ].map(([y, a, reach, tipY, from]) => {
    const mesh = limb(bark, 0.024, 0.3);
    group.add(mesh);
    const base = v(0, y, 0), tip = v(Math.cos(a) * reach, tipY, Math.sin(a) * reach);
    const twigs = [-1, 1].map((side) => {
      const twig = limb(bark, 0.01, 0.35);
      group.add(twig);
      const start = base.clone().lerp(tip, 0.55);
      const end = v(Math.cos(a + side * 0.8) * reach * 0.95, tipY - 0.02 + side * 0.04, Math.sin(a + side * 0.8) * reach * 0.95);
      return { mesh: twig, start, end };
    });
    return { mesh, from, base, tip, twigs };
  });

  // One cluster of leaves at every branch tip, one on top and two filling the middle.
  const clusters = [
    ...branches.map((b) => ({ at: b.tip, from: b.from, r: 0.13 })),
    { at: v(0.02, 0.75, -0.01), from: 0, r: 0.14 },
    { at: v(-0.05, 0.62, 0.07), from: 0.35, r: 0.15 },
    { at: v(0.07, 0.6, -0.07), from: 0.55, r: 0.15 },
  ];

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -1);
  leafShape.quadraticCurveTo(0.75, -0.2, 0, 1);
  leafShape.quadraticCurveTo(-0.75, -0.2, 0, -1);
  const leaves = new THREE.InstancedMesh(
    fold(new THREE.ShapeGeometry(leafShape, 6)),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    clusters.length * PER_CLUSTER,
  );
  const spots = [];
  for (const c of clusters) {
    for (let i = 0; i < PER_CLUSTER; i++) {
      const dir = v(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      spots.push({
        c, i,
        offset: dir.multiplyScalar(c.r * (0.35 + 0.65 * Math.sqrt(rand()))),
        turn: new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 2, rand() * 6.3, (rand() - 0.5) * 2)),
        size: 0.028 + rand() * 0.016,
        tone: Math.floor(rand() * 3),
      });
    }
  }
  const blossoms = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.014, 0),
    new THREE.MeshLambertMaterial({ color: 0xffd7e6, emissive: 0x442230 }),
    clusters.length * 7,
  );
  leaves.frustumCulled = blossoms.frustumCulled = false; // instances move as the tree grows
  group.add(leaves, blossoms);

  let growth = 0, season = 'summer', thirsty = false, built = '';
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), colour = new THREE.Color();
  const ease = (x) => THREE.MathUtils.smoothstep(x, 0, 1);

  function build() {
    const g = Math.round(growth * 200) / 200;
    const key = `${g} ${season} ${thirsty}`;
    if (key === built) return;
    built = key;

    const girth = 0.4 + 0.75 * g;
    place(trunk, v(0, 0, 0), trunkTop, 1, girth);
    place(leader, trunkTop, v(0.02, 0.74, -0.015), 1, girth);
    for (const r of roots) {
      r.mesh.visible = g > 0.2;
      place(r.mesh, v(0, 0.045, 0), r.tip, ease((g - 0.2) * 3), girth);
    }
    // How far a part that appears at `from` has come out.
    const out = (from) => (from === 0 ? 0.55 + 0.45 * g : ease((g - from) / 0.2));
    for (const b of branches) {
      const k = out(b.from);
      b.mesh.visible = k > 0;
      place(b.mesh, b.base, b.tip, k, girth);
      for (const t of b.twigs) {
        const grownTwig = k * ease((g - b.from - 0.2) * 3); // twigs follow later
        t.mesh.visible = grownTwig > 0;
        place(t.mesh, t.start, t.end, grownTwig, girth);
      }
    }

    const share = season === 'winter' ? 0.25 : 0.45 + 0.55 * g; // bare in winter, denser with age
    const tones = LEAVES[thirsty ? 'thirsty' : season];
    let n = 0, f = 0;
    for (const leaf of spots) {
      const { c, i } = leaf;
      const k = out(c.from);
      if (k <= 0) continue;
      // The cluster rides on the tip of its branch while that is still growing.
      const base = c.from === 0 || c.at.y > 0.74 ? c.at : p.set(0, 0.4, 0).lerp(c.at, k);
      const centre = base.clone();
      p.copy(leaf.offset).multiplyScalar((0.5 + 0.5 * g) * k).add(centre);
      if (thirsty) p.y -= 0.025;
      if (i < PER_CLUSTER * share) {
        const size = leaf.size * (1.6 - 0.6 * g) * k;
        leaves.setMatrixAt(n, m.compose(p, leaf.turn, s.setScalar(size)));
        leaves.setColorAt(n++, colour.set(tones[leaf.tone]));
      }
      if (season === 'spring' && !thirsty && g > 0.15 && i < 7) {
        p.copy(leaf.offset).multiplyScalar((0.55 + 0.55 * g) * k).add(centre);
        blossoms.setMatrixAt(f++, m.compose(p, leaf.turn, s.setScalar(k)));
      }
    }
    leaves.count = n;
    blossoms.count = f;
    leaves.instanceMatrix.needsUpdate = blossoms.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  }
  build();

  return {
    group,
    setGrowth(value) { growth = THREE.MathUtils.clamp(value, 0, 1); build(); },
    setLook(seasonName, isThirsty) { season = seasonName; thirsty = isThirsty; build(); },
  };
}

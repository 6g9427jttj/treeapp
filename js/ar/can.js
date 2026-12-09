// The watering can. Built in code; the camera sees its back, top and spout.
import * as THREE from 'three';

const rad = THREE.MathUtils.degToRad;

export function createCan() {
  const can = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x4f93c4, roughness: 0.35, metalness: 0.35, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc9d4da, roughness: 0.3, metalness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d3445, roughness: 0.8 });
  const add = (parent, geo, material, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(0, y, z);
    parent.add(mesh);
    return mesh;
  };
  const ring = (radius, thickness) => new THREE.TorusGeometry(radius, thickness, 8, 40).rotateX(Math.PI / 2);

  // Body: a slightly waisted tin with an open top, water inside and raised bands.
  const profile = [[0, -0.13], [0.15, -0.13], [0.163, -0.11], [0.154, 0], [0.163, 0.11], [0.156, 0.13]];
  add(can, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 40), paint);
  add(can, new THREE.CircleGeometry(0.152, 40).rotateX(-Math.PI / 2), dark, 0.085);
  add(can, ring(0.157, 0.009), trim, 0.13);
  add(can, ring(0.164, 0.006), trim, 0.085);
  add(can, ring(0.162, 0.008), trim, -0.115);

  // Handles: one arching over the top, one at the back.
  const handle = (points) => add(can, new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(([y, z]) => new THREE.Vector3(0, y, z))), 32, 0.017, 10), paint);
  handle([[0.12, -0.09], [0.23, -0.04], [0.24, 0.06], [0.12, 0.13]]);
  handle([[0.1, 0.15], [0.07, 0.25], [-0.05, 0.25], [-0.09, 0.15]]);

  // Spout with a brass collar and a sprinkler head full of holes.
  const spout = new THREE.Group();
  add(spout, new THREE.CylinderGeometry(0.028, 0.048, 0.36, 20), paint, 0.18);
  add(spout, ring(0.04, 0.008), trim, 0.1);
  add(spout, new THREE.CylinderGeometry(0.078, 0.03, 0.06, 24), trim, 0.37);
  add(spout, new THREE.CircleGeometry(0.07, 24).rotateX(-Math.PI / 2), trim, 0.401);
  const hole = new THREE.CircleGeometry(0.006, 8).rotateX(-Math.PI / 2);
  for (const [count, radius] of [[1, 0], [6, 0.024], [12, 0.049]]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      add(spout, hole, dark, 0.402).position.set(Math.cos(a) * radius, 0.402, Math.sin(a) * radius);
    }
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.y = 0.41;
  spout.add(muzzle);
  spout.position.set(0, -0.05, -0.1);
  spout.rotation.x = -rad(50); // rises 40 degrees above the camera's line of sight
  can.add(spout);
  return { group: can, spout, muzzle };
}

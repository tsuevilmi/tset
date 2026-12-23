import * as THREE from 'three';

// Lightweight decorative builders. Targets are supplied by the cinema layout.
export function createBuilders(scene, target) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x101014 });
  const red = new THREE.MeshBasicMaterial({ color: 0xff2020 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xf1b832 });
  const clothes = new THREE.MeshStandardMaterial({ color: 0x596b79 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc3a087 });
  const box = (parent, w, h, d, mat, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  const people = [];
  for (let i = 0; i < 3; i++) {
    const root = new THREE.Group();
    box(root, .42, .62, .25, clothes, 0, 1.05, 0);
    box(root, .35, .35, .3, skin, 0, 1.55, 0);
    box(root, .47, .12, .4, helmet, 0, 1.77, 0);
    box(root, .34, .12, .3, helmet, 0, 1.86, 0);
    for (const x of [-.09, .09]) {
      box(root, .12, .12, .04, dark, x, 1.58, .16);
      box(root, .045, .045, .02, red, x, 1.58, .19);
    }
    const legs = [-.12, .12].map(x => {
      const pivot = new THREE.Group(); pivot.position.set(x, .76, 0);
      box(pivot, .15, .7, .17, dark, 0, -.35, 0); root.add(pivot); return pivot;
    });
    const arms = [-.29, .29].map(x => {
      const pivot = new THREE.Group(); pivot.position.set(x, 1.3, 0);
      box(pivot, .13, .52, .16, clothes, 0, -.25, 0); root.add(pivot); return pivot;
    });
    root.position.set(target.x + (i - 1) * 1.1, 0, target.z + 2.5);
    scene.add(root);
    people.push({ root, legs, arms, phase: i * 2, home: root.position.clone() });
  }
  let remaining = 0;
  return {
    notify() { remaining = 8; },
    update(dt) {
      if (remaining <= 0) return;
      remaining = Math.max(0, remaining - dt);
      for (let i = 0; i < people.length; i++) {
        const p = people[i], t = 8 - remaining;
        const approach = Math.min(1, t / 2);
        const retreat = Math.max(0, (t - 6) / 2);
        const amount = approach * (1 - retreat);
        p.root.position.copy(p.home);
        p.root.position.z -= amount * 1.7;
        p.root.rotation.y = Math.PI;
        const step = Math.sin(t * 9 + p.phase) * .35 * ((t < 2 || t > 6) ? 1 : 0);
        p.legs[0].rotation.x = step; p.legs[1].rotation.x = -step;
        p.arms[0].rotation.x = p.arms[1].rotation.x = t >= 2 && t <= 6 ? -1.1 : 0;
      }
    }
  };
}

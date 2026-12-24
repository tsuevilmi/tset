import * as THREE from 'three';

export function createEyeBar({
  scene, camera, CINEMA_W, CINEMA_CENTER_X, CINEMA_HALF_D, WALL_T,
  addCollider, floorSurfaces, ceilingSurfaces, createPursuerEye,
  thiefCubeGeometry, thiefBezelGeometry, thiefPupilGeometry, thiefGlintGeometry
}) {
const EYE_BAR_WIDTH = Math.min(15, Math.max(12, CINEMA_W - 5));
const EYE_BAR_DEPTH = 11.2;
const EYE_BAR_HEIGHT = 3.85;
const EYE_BAR_WALL = 0.32;
const EYE_BAR_CENTER_X = CINEMA_CENTER_X + 0.5;
const EYE_BAR_CENTER_Z = CINEMA_HALF_D + WALL_T / 2 + 0.5 + EYE_BAR_DEPTH / 2;
const EYE_BAR_FRONT_Z = EYE_BAR_CENTER_Z - EYE_BAR_DEPTH / 2;
const EYE_BAR_BACK_Z = EYE_BAR_CENTER_Z + EYE_BAR_DEPTH / 2;
const EYE_BAR_LEFT_X = EYE_BAR_CENTER_X - EYE_BAR_WIDTH / 2;
const EYE_BAR_RIGHT_X = EYE_BAR_CENTER_X + EYE_BAR_WIDTH / 2;

const eyeBarFloorMat = new THREE.MeshBasicMaterial({
  color: 0x100d1c, toneMapped: false
});
const eyeBarCeilingMat = new THREE.MeshBasicMaterial({
  color: 0x080913, side: THREE.DoubleSide, toneMapped: false
});
const eyeBarWallMat = new THREE.MeshStandardMaterial({
  color: 0x10101c, emissive: 0x180b2d, emissiveIntensity: 0.65,
  roughness: 0.78, metalness: 0.28
});
const eyeBarBlackMat = new THREE.MeshStandardMaterial({
  color: 0x080910, roughness: 0.34, metalness: 0.62
});
const eyeBarCounterMat = new THREE.MeshStandardMaterial({
  color: 0x21182e, emissive: 0x190a32, emissiveIntensity: 0.42,
  roughness: 0.3, metalness: 0.58
});
const eyeBarTopMat = new THREE.MeshStandardMaterial({
  color: 0x171c30, emissive: 0x07384c, emissiveIntensity: 0.5,
  roughness: 0.24, metalness: 0.7
});
const eyeBarCyanMat = new THREE.MeshBasicMaterial({
  color: 0x3df7ff, toneMapped: false
});
const eyeBarPinkMat = new THREE.MeshBasicMaterial({
  color: 0xff36c7, toneMapped: false
});
const eyeBarGoldMat = new THREE.MeshBasicMaterial({
  color: 0xffd27a, toneMapped: false
});
const eyeBarTableMat = new THREE.MeshStandardMaterial({
  color: 0x181b2a, emissive: 0x091b32, emissiveIntensity: 0.5,
  roughness: 0.25, metalness: 0.62
});
const eyeBarStoolMat = new THREE.MeshStandardMaterial({
  color: 0x252031, roughness: 0.4, metalness: 0.45
});

function addEyeBarWall(x, z, width, depth) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, EYE_BAR_HEIGHT, depth),
    eyeBarWallMat
  );
  mesh.position.set(x, EYE_BAR_HEIGHT / 2, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  scene.add(mesh);
  addCollider(x, z, width, depth, EYE_BAR_HEIGHT);
  return mesh;
}

// Пол и потолок не видны из кинозала: между ними и залом остаётся сплошная стена.
// Пол заходит под основание стен с небольшим запасом: так по периметру
// не остаётся открытых полос даже из-за погрешностей растеризации.
const eyeBarFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(EYE_BAR_WIDTH + 0.08, EYE_BAR_DEPTH + 0.08),
  eyeBarFloorMat
);
eyeBarFloor.rotation.x = -Math.PI / 2;
eyeBarFloor.position.set(EYE_BAR_CENTER_X, 0.035, EYE_BAR_CENTER_Z);
eyeBarFloor.receiveShadow = false;
scene.add(eyeBarFloor);
floorSurfaces.push(eyeBarFloor);

const eyeBarCeiling = new THREE.Mesh(
  new THREE.PlaneGeometry(EYE_BAR_WIDTH, EYE_BAR_DEPTH),
  eyeBarCeilingMat
);
eyeBarCeiling.rotation.x = -Math.PI / 2;
eyeBarCeiling.position.set(EYE_BAR_CENTER_X, EYE_BAR_HEIGHT, EYE_BAR_CENTER_Z);
scene.add(eyeBarCeiling);
ceilingSurfaces.push(eyeBarCeiling);

// Все четыре стены сплошные. Ни двери, ни окна, ни прохода здесь нет.
addEyeBarWall(EYE_BAR_CENTER_X, EYE_BAR_FRONT_Z, EYE_BAR_WIDTH, EYE_BAR_WALL);
addEyeBarWall(EYE_BAR_CENTER_X, EYE_BAR_BACK_Z, EYE_BAR_WIDTH, EYE_BAR_WALL);
addEyeBarWall(EYE_BAR_LEFT_X, EYE_BAR_CENTER_Z, EYE_BAR_WALL, EYE_BAR_DEPTH);
addEyeBarWall(EYE_BAR_RIGHT_X, EYE_BAR_CENTER_Z, EYE_BAR_WALL, EYE_BAR_DEPTH);

function addEyeBarBox(geometry, material, x, y, z, collider = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  scene.add(mesh);
  if (collider) addCollider(x, z, collider.width, collider.depth, collider.height, collider.yBase || 0);
  return mesh;
}

function addEyeBarNeon(x, y, z, width, height, material, rotationY = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.045), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotationY;
  mesh.renderOrder = 2;
  scene.add(mesh);
  return mesh;
}

// Neon wall ribs and floor-level guide lines.
for (const side of [-1, 1]) {
  const x = EYE_BAR_CENTER_X + side * (EYE_BAR_WIDTH / 2 - 0.19);
  addEyeBarBox(new THREE.BoxGeometry(0.08, 3.2, 0.08), eyeBarCyanMat, x, 1.75, EYE_BAR_CENTER_Z);
  addEyeBarBox(new THREE.BoxGeometry(0.08, 3.2, 0.08), eyeBarPinkMat, x, 1.75, EYE_BAR_CENTER_Z - 2.2);
}
addEyeBarNeon(EYE_BAR_CENTER_X, 0.12, EYE_BAR_FRONT_Z + 0.32, EYE_BAR_WIDTH - 0.9, 0.055, eyeBarPinkMat);
addEyeBarNeon(EYE_BAR_CENTER_X, 0.12, EYE_BAR_BACK_Z - 0.32, EYE_BAR_WIDTH - 0.9, 0.055, eyeBarCyanMat);

// EYE BAR sign on the back wall.
const eyeBarSignCanvas = document.createElement('canvas');
eyeBarSignCanvas.width = 1024;
eyeBarSignCanvas.height = 256;
const eyeBarSignContext = eyeBarSignCanvas.getContext('2d');
eyeBarSignContext.clearRect(0, 0, 1024, 256);
eyeBarSignContext.textAlign = 'center';
eyeBarSignContext.textBaseline = 'middle';
eyeBarSignContext.shadowColor = '#24eaff';
eyeBarSignContext.shadowBlur = 34;
eyeBarSignContext.fillStyle = '#d9ffff';
eyeBarSignContext.font = 'bold 142px Courier New';
eyeBarSignContext.fillText('EYE BAR', 512, 122);
eyeBarSignContext.shadowBlur = 8;
eyeBarSignContext.lineWidth = 3;
eyeBarSignContext.strokeStyle = '#ff39cf';
eyeBarSignContext.strokeText('EYE BAR', 512, 122);
const eyeBarSignTexture = new THREE.CanvasTexture(eyeBarSignCanvas);
eyeBarSignTexture.colorSpace = THREE.SRGBColorSpace;
const eyeBarSign = new THREE.Mesh(
  new THREE.PlaneGeometry(5.5, 1.38),
  new THREE.MeshBasicMaterial({
    map: eyeBarSignTexture, transparent: true, toneMapped: false,
    side: THREE.DoubleSide, depthWrite: false
  })
);
eyeBarSign.position.set(EYE_BAR_CENTER_X, 3.13, EYE_BAR_BACK_Z - EYE_BAR_WALL / 2 - 0.025);
eyeBarSign.rotation.y = Math.PI;
scene.add(eyeBarSign);

// The counter faces the room's entrance wall; the bartender floats behind it.
const eyeBarCounterZ = EYE_BAR_BACK_Z - 1.55;
addEyeBarBox(
  new THREE.BoxGeometry(8.7, 1.05, 0.92),
  eyeBarCounterMat, EYE_BAR_CENTER_X, 0.78, eyeBarCounterZ,
  { width: 8.7, depth: 0.92, height: 1.05, yBase: 0.25 }
);
addEyeBarBox(
  new THREE.BoxGeometry(8.95, 0.11, 1.08),
  eyeBarTopMat, EYE_BAR_CENTER_X, 1.34, eyeBarCounterZ
);
addEyeBarBox(
  new THREE.BoxGeometry(8.9, 0.055, 0.055),
  eyeBarPinkMat, EYE_BAR_CENTER_X, 1.28, eyeBarCounterZ - 0.49
);
for (let index = 0; index < 4; index++) {
  const x = EYE_BAR_CENTER_X - 3.15 + index * 2.1;
  addEyeBarBox(
    new THREE.CylinderGeometry(0.34, 0.39, 0.12, 20),
    eyeBarStoolMat, x, 0.62, eyeBarCounterZ - 1.12,
    { width: 0.7, depth: 0.7, height: 0.75, yBase: 0 }
  );
  addEyeBarBox(
    new THREE.CylinderGeometry(0.055, 0.055, 0.54, 10),
    eyeBarBlackMat, x, 0.3, eyeBarCounterZ - 1.12
  );
}

// Three low lounge tables with neon rings and little floating stools.
const eyeBarTableCenters = [
  new THREE.Vector3(EYE_BAR_CENTER_X - 4.35, 0, EYE_BAR_CENTER_Z - 1.45),
  new THREE.Vector3(EYE_BAR_CENTER_X, 0, EYE_BAR_CENTER_Z - 1.45),
  new THREE.Vector3(EYE_BAR_CENTER_X + 4.35, 0, EYE_BAR_CENTER_Z - 1.45)
];
for (let index = 0; index < eyeBarTableCenters.length; index++) {
  const center = eyeBarTableCenters[index];
  addEyeBarBox(
    new THREE.CylinderGeometry(0.92, 0.98, 0.16, 28),
    eyeBarTableMat, center.x, 0.78, center.z,
    { width: 1.9, depth: 1.9, height: 0.9, yBase: 0 }
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.88, 0.035, 8, 36),
    index === 1 ? eyeBarGoldMat : (index === 0 ? eyeBarCyanMat : eyeBarPinkMat)
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.set(center.x, 0.88, center.z);
  scene.add(ring);
  for (const side of [-1, 1]) {
    const stoolX = center.x + side * 1.3;
    addEyeBarBox(
      new THREE.CylinderGeometry(0.28, 0.32, 0.12, 18),
      eyeBarStoolMat, stoolX, 0.52, center.z,
      { width: 0.58, depth: 0.58, height: 0.58, yBase: 0 }
    );
    addEyeBarBox(
      new THREE.CylinderGeometry(0.045, 0.045, 0.46, 8),
      eyeBarBlackMat, stoolX, 0.23, center.z
    );
  }
}

// Reuse the pursuer eye rig with friendly behavior and red pupils, without aura.
const eyeBarFriendlyPalettes = [
  {
    edge: 0x52dff0, shell: 0xe7f7ff, bezel: 0x43d9ef,
    bezelGlow: 0x115e70, pupil: 0xe0002a
  },
  {
    edge: 0xff8bd5, shell: 0xffeff8, bezel: 0xff80cd,
    bezelGlow: 0x70264f, pupil: 0xe0002a
  },
  {
    edge: 0xffd58b, shell: 0xfff5df, bezel: 0xffcc75,
    bezelGlow: 0x73501d, pupil: 0xe0002a
  }
];
const eyeBarFriendlyMaterials = eyeBarFriendlyPalettes.map(palette => ({
  shell: new THREE.MeshPhysicalMaterial({
    color: palette.shell, roughness: 0.24, metalness: 0.08,
    clearcoat: 0.9, emissive: 0x10202b, emissiveIntensity: 0.12
  }),
  edge: new THREE.LineBasicMaterial({ color: palette.edge }),
  bezel: new THREE.MeshStandardMaterial({
    color: palette.bezel, emissive: palette.bezelGlow,
    emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.14
  }),
  pupil: new THREE.MeshBasicMaterial({ color: palette.pupil }),
  glint: new THREE.MeshBasicMaterial({ color: 0xffffff })
}));

function createEyeBarEye(scale = 1, irisIndex = 0) {
  const palette = eyeBarFriendlyMaterials[irisIndex % eyeBarFriendlyMaterials.length];
  const root = createPursuerEye(false);
  const phaseVisual = root.userData.phaseVisual;

  // Remove the pursuer's aura sprites; keep the eye's red pupil geometry.
  for (const child of [...phaseVisual.children]) {
    if (child.isSprite) {
      phaseVisual.remove(child);
      continue;
    }
    if (child.isLineSegments) {
      child.material = palette.edge;
    } else if (child.isMesh) {
      if (child.geometry === thiefCubeGeometry) child.material = palette.shell;
      else if (child.geometry === thiefBezelGeometry) child.material = palette.bezel;
      else if (child.geometry === thiefPupilGeometry) child.material = palette.pupil;
      else if (child.geometry === thiefGlintGeometry) child.material = palette.glint;
    }
  }

  root.visible = true;
  root.scale.setScalar(scale);
  root.userData.friendly = true;
  scene.add(root);
  return root;
}

const eyeBarVisitors = [];
function addEyeBarVisitor(root, center, options = {}) {
  const visitor = {
    root,
    center: center.clone(),
    phase: Number(options.phase) || 0,
    orbitRadius: Number(options.orbitRadius) || 0,
    orbitSpeed: Number(options.orbitSpeed) || 0.35,
    baseY: Number(options.baseY) || 2.05,
    glanceAt: 0,
    glanceUntil: 0,
    nextGlanceAt: 2.5 + Math.random() * 6,
    idleDirection: new THREE.Vector3(),
    targetQuaternion: new THREE.Quaternion(),
    lookDirection: new THREE.Vector3()
  };
  eyeBarVisitors.push(visitor);
  return visitor;
}

// Five regulars lazily orbit their own tables, two eyes sharing the side lounges.
[
  { table: 0, phase: 0.2, radius: 0.65, y: 1.95, iris: 0 },
  { table: 0, phase: 2.9, radius: 0.48, y: 2.25, iris: 1 },
  { table: 1, phase: 1.5, radius: 0.62, y: 2.12, iris: 2 },
  { table: 2, phase: 0.65, radius: 0.56, y: 2.0, iris: 1 },
  { table: 2, phase: 3.4, radius: 0.7, y: 2.3, iris: 0 }
].forEach((config, index) => {
  const center = eyeBarTableCenters[config.table];
  const eye = createEyeBarEye(0.78 + (index % 2) * 0.08, config.iris);
  addEyeBarVisitor(eye, center, {
    phase: config.phase,
    orbitRadius: config.radius,
    orbitSpeed: 0.28 + index * 0.045,
    baseY: config.y
  });
});

// The bartender stays behind the counter and occasionally gives the guest a curious glance.
const eyeBarBartender = createEyeBarEye(1.05, 0);
addEyeBarVisitor(
  eyeBarBartender,
  new THREE.Vector3(EYE_BAR_CENTER_X, 2.18, eyeBarCounterZ + 0.35),
  { baseY: 2.18, orbitRadius: 0, phase: 1.2, orbitSpeed: 0 }
);

// Tiny neon glasses and light clusters on the counter.
for (let index = 0; index < 3; index++) {
  const x = EYE_BAR_CENTER_X - 1.8 + index * 1.8;
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 0.28, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: index === 1 ? 0x5ffbff : 0xff7cda,
      transparent: true, opacity: 0.55, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false
    })
  );
  glass.position.set(x, 1.53, eyeBarCounterZ - 0.08);
  scene.add(glass);
}


/* Bottles on a narrow back-bar shelf behind the bartender. */
const eyeBarBottleShelfZ = EYE_BAR_BACK_Z - EYE_BAR_WALL / 2 - 0.09;
addEyeBarBox(
  new THREE.BoxGeometry(5.4, 0.12, 0.42),
  eyeBarBlackMat, EYE_BAR_CENTER_X, 2.62, eyeBarBottleShelfZ
);
const bottleMaterials = [
  new THREE.MeshPhysicalMaterial({ color: 0x164b36, roughness: 0.18, metalness: 0.12, transmission: 0.12 }),
  new THREE.MeshPhysicalMaterial({ color: 0x75401b, roughness: 0.2, metalness: 0.08, transmission: 0.08 }),
  new THREE.MeshPhysicalMaterial({ color: 0x263e78, roughness: 0.18, metalness: 0.1, transmission: 0.1 }),
  new THREE.MeshPhysicalMaterial({ color: 0x6a244d, roughness: 0.2, metalness: 0.08, transmission: 0.08 }),
  new THREE.MeshPhysicalMaterial({ color: 0x8a6b22, roughness: 0.2, metalness: 0.08, transmission: 0.08 })
];
const bottleCorkMaterial = new THREE.MeshStandardMaterial({ color: 0xb58a55, roughness: 0.85 });
for (let index = 0; index < 7; index++) {
  const x = EYE_BAR_CENTER_X - 2.35 + index * 0.78;
  const bottle = new THREE.Group();
  const material = bottleMaterials[index % bottleMaterials.length];
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.48, 12), material);
  body.position.y = 0.3;
  bottle.add(body);
  const shoulder = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.18, 12), material);
  shoulder.position.y = 0.63;
  shoulder.rotation.x = Math.PI;
  bottle.add(shoulder);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.065, 0.2, 10), material);
  neck.position.y = 0.78;
  bottle.add(neck);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), bottleCorkMaterial);
  cork.position.y = 0.92;
  bottle.add(cork);
  bottle.position.set(x, 2.68, eyeBarBottleShelfZ - 0.18);
  bottle.rotation.z = (index % 2 ? 1 : -1) * 0.025;
  scene.add(bottle);
}

// Local point lights are kept short-range so they do not spill through the sealed wall into the cinema.
const eyeBarCyanLight = new THREE.PointLight(0x25eaff, 1.4, 4.2, 2);
eyeBarCyanLight.position.set(EYE_BAR_CENTER_X - 2.8, 2.8, EYE_BAR_CENTER_Z - 0.8);
eyeBarCyanLight.castShadow = false;
scene.add(eyeBarCyanLight);
const eyeBarPinkLight = new THREE.PointLight(0xff32c8, 1.25, 4.2, 2);
eyeBarPinkLight.position.set(EYE_BAR_CENTER_X + 2.8, 2.6, EYE_BAR_CENTER_Z + 0.8);
eyeBarPinkLight.castShadow = false;
scene.add(eyeBarPinkLight);
const eyeBarGoldLight = new THREE.PointLight(0xffbd63, 0.8, 3.8, 2);
eyeBarGoldLight.position.set(EYE_BAR_CENTER_X, 2.2, EYE_BAR_CENTER_Z);
eyeBarGoldLight.castShadow = false;
scene.add(eyeBarGoldLight);

const eyeBarLookForward = new THREE.Vector3(0, 0, 1);
const eyeBarLookTarget = new THREE.Vector3();
function update(dt) {
  const now = eyeBarClock + dt;
  eyeBarClock = now;
  const playerIsInside = isInsideEyeBar(camera.position.x, camera.position.z, camera.position.y);

  for (const visitor of eyeBarVisitors) {
    if (visitor.orbitRadius > 0) {
      const angle = now * visitor.orbitSpeed + visitor.phase;
      visitor.root.position.set(
        visitor.center.x + Math.cos(angle) * visitor.orbitRadius,
        visitor.baseY + Math.sin(now * 1.55 + visitor.phase) * 0.16,
        visitor.center.z + Math.sin(angle) * visitor.orbitRadius
      );
      visitor.root.rotation.z = Math.sin(now * 1.1 + visitor.phase) * 0.045;
    } else {
      visitor.root.position.set(
        visitor.center.x + Math.sin(now * 0.7) * 0.06,
        visitor.baseY + Math.sin(now * 1.3 + visitor.phase) * 0.09,
        visitor.center.z
      );
      visitor.root.rotation.z = Math.sin(now * 0.9) * 0.025;
    }

    if (playerIsInside && now >= visitor.nextGlanceAt) {
      visitor.glanceUntil = now + 1.25 + Math.random() * 0.85;
      visitor.nextGlanceAt = visitor.glanceUntil + 3.2 + Math.random() * 5.2;
    }
    const glancing = playerIsInside && now < visitor.glanceUntil;
    if (glancing) {
      eyeBarLookTarget.copy(camera.position);
    } else {
      eyeBarLookTarget.set(
        visitor.center.x + Math.cos(visitor.phase + now * 0.22) * 1.1,
        visitor.baseY + Math.sin(now * 0.6 + visitor.phase) * 0.2,
        visitor.center.z + Math.sin(visitor.phase + now * 0.22) * 1.1
      );
    }
    const lookDirection = visitor.lookDirection.subVectors(eyeBarLookTarget, visitor.root.position).normalize();
    if (lookDirection.lengthSq() > 0.001) {
      visitor.targetQuaternion.setFromUnitVectors(eyeBarLookForward, lookDirection);
      visitor.root.quaternion.slerp(
        visitor.targetQuaternion,
        1 - Math.exp(-dt * (glancing ? 2.7 : 1.2))
      );
    }
  }
  eyeBarCyanLight.intensity = 1.2 + Math.sin(now * 1.7) * 0.16;
  eyeBarPinkLight.intensity = 1.1 + Math.sin(now * 1.35 + 1.4) * 0.18;
  eyeBarGoldLight.intensity = 0.72 + Math.sin(now * 2.1) * 0.08;
}
let eyeBarClock = 0;

function isInsideEyeBar(x, z, y = 1.7) {
  return x > EYE_BAR_LEFT_X + 0.2 && x < EYE_BAR_RIGHT_X - 0.2 &&
    z > EYE_BAR_FRONT_Z + 0.2 && z < EYE_BAR_BACK_Z - 0.2 &&
    y >= 0 && y <= EYE_BAR_HEIGHT + 1.2;
}

return { update, isInside: isInsideEyeBar };

}

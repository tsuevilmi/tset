import * as THREE from 'three';

// Three floating black eyes with red pupils. They exist in the scene but remain
// invisible until a newly added exhibit gives them a placement task.
export function createBuilders(scene, camera) {
  const eyeShape = new THREE.Shape();
  eyeShape.moveTo(-0.36, -0.36);
  eyeShape.lineTo(0.36, -0.36);
  eyeShape.lineTo(0.36, 0.36);
  eyeShape.lineTo(-0.36, 0.36);
  eyeShape.closePath();
  const eyeGeometry = new THREE.ExtrudeGeometry(eyeShape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.055,
    bevelThickness: 0.055,
    steps: 1,
    curveSegments: 1
  });
  eyeGeometry.center();
  const black = new THREE.MeshPhysicalMaterial({
    color: 0x030305, roughness: 0.24, metalness: 0.12, clearcoat: 0.9
  });
  const bevelBlack = new THREE.MeshPhysicalMaterial({
    color: 0x17171d, roughness: 0.34, metalness: 0.18, clearcoat: 0.65
  });
  const red = new THREE.MeshBasicMaterial({ color: 0xff1717 });
  const eyes = [];

  for (let index = 0; index < 3; index++) {
    const root = new THREE.Group();
    const eyeball = new THREE.Mesh(eyeGeometry, [black, bevelBlack]);
    root.add(eyeball);

    const redPupil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.09), red);
    redPupil.position.set(0, 0, 0.465);
    root.add(redPupil);

    const glint = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.06, 0.025),
      new THREE.MeshBasicMaterial({ color: 0xffc0c0 })
    );
    glint.position.set(-0.075, 0.085, 0.52);
    root.add(glint);

    root.visible = false;
    scene.add(root);
    eyes.push({ root, phase: index * (Math.PI * 2 / 3), home: new THREE.Vector3() });
  }

  const queue = [];
  let active = null;
  let elapsed = 0;

  function startNext() {
    if (active || !queue.length) return;
    active = queue.shift();
    elapsed = 0;
    const target = active.target;
    eyes.forEach((eye, index) => {
      const angle = eye.phase;
      eye.home.set(
        target.x + Math.cos(angle) * 0.72,
        target.y + 0.42 + (index === 1 ? 0.18 : 0),
        target.z + Math.sin(angle) * 0.72
      );
      eye.root.position.set(
        target.x + Math.cos(angle) * 2.4,
        target.y + 2.0 + index * 0.22,
        target.z + Math.sin(angle) * 2.4
      );
      eye.root.visible = true;
      eye.root.scale.setScalar(0.05);
    });
  }

  function enqueue(target, place, animateTask) {
    const point = target && target.isVector3
      ? target
      : new THREE.Vector3(Number(target?.x) || 0, Number(target?.y) || 0, Number(target?.z) || 0);
    queue.push({ target: point, place: typeof place === 'function' ? place : () => {}, animate: typeof animateTask === 'function' ? animateTask : null, placed: false });
    startNext();
  }

  function update(dt) {
    if (!active) startNext();
    if (!active) return;

    elapsed += Math.min(dt, 0.1);
    const approachDuration = 1.7;
    const workDuration = 4.2;
    const leaveDuration = 1.2;
    const total = approachDuration + workDuration + leaveDuration;
    const target = active.target;

    eyes.forEach((eye, index) => {
      const t = Math.min(1, elapsed / approachDuration);
      const eased = t * t * (3 - 2 * t);
      const hover = Math.sin(elapsed * 5 + eye.phase) * 0.055;
      const destination = new THREE.Vector3(
        target.x + Math.cos(eye.phase) * 0.72,
        target.y + 0.42 + (index === 1 ? 0.18 : 0),
        target.z + Math.sin(eye.phase) * 0.72
      );
      eye.home.copy(destination);
      const start = new THREE.Vector3(
        target.x + Math.cos(eye.phase) * 2.4,
        target.y + 2.0 + index * 0.22,
        target.z + Math.sin(eye.phase) * 2.4
      );

      if (elapsed <= approachDuration) {
        eye.root.position.lerpVectors(start, destination, eased);
        eye.root.scale.setScalar(0.05 + 0.95 * eased);
      } else if (elapsed <= approachDuration + workDuration) {
        const workProgress = THREE.MathUtils.clamp((elapsed - approachDuration) / workDuration, 0, 1);
        if (active.animate) active.animate(workProgress);
        const orbit = elapsed * 1.15 + eye.phase;
        eye.root.position.set(
          target.x + Math.cos(orbit) * 0.72,
          target.y + 0.42 + hover,
          target.z + Math.sin(orbit) * 0.72
        );
        eye.root.scale.setScalar(1 + Math.sin(elapsed * 8 + eye.phase) * 0.06);
        eye.root.rotation.z = Math.sin(elapsed * 4 + eye.phase) * 0.12;
      } else {
        const leaveT = THREE.MathUtils.clamp((elapsed - approachDuration - workDuration) / leaveDuration, 0, 1);
        const easedLeave = leaveT * leaveT * (3 - 2 * leaveT);
        const end = new THREE.Vector3(
          target.x + Math.cos(eye.phase) * 2.4,
          target.y + 2.0 + index * 0.22,
          target.z + Math.sin(eye.phase) * 2.4
        );
        eye.root.position.lerpVectors(eye.home, end, easedLeave);
        eye.root.scale.setScalar(1 - easedLeave);
      }
      eye.root.lookAt(camera.position);
    });

    // The exhibit appears only after all three eyes have reached its location.
    if (!active.placed && elapsed >= approachDuration) {
      active.placed = true;
      try { active.place(); } catch (error) { console.error('Не удалось разместить экспонат:', error); }
    }

    if (elapsed >= total) {
      eyes.forEach(eye => {
        eye.root.visible = false;
        eye.root.scale.setScalar(1);
      });
      active = null;
      startNext();
    }
  }

  return { enqueue, update };
}

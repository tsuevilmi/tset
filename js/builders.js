import * as THREE from 'three';

// Three cubic builders. Their front face is permanently aimed at the work area,
// never at the player's camera.
export function createBuilders(scene, camera) {
  const cubeGeometry = new THREE.BoxGeometry(1.0, 1.0, 1.0);
  const cubeMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x050507, roughness: 0.25, metalness: 0.16, clearcoat: 0.85
  });
  const edgeGeometry = new THREE.EdgesGeometry(cubeGeometry);
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x303039 });
  const bezelGeometry = new THREE.BoxGeometry(0.46, 0.42, 0.07);
  const pupilGeometry = new THREE.BoxGeometry(0.34, 0.32, 0.13);
  const glintGeometry = new THREE.BoxGeometry(0.075, 0.075, 0.035);
  const bezelMaterial = new THREE.MeshStandardMaterial({
    color: 0x240707, roughness: 0.36, metalness: 0.12
  });
  const pupilMaterial = new THREE.MeshBasicMaterial({ color: 0xff1717 });
  const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xffd0d0 });
  const eyes = [];

  for (let index = 0; index < 3; index++) {
    const root = new THREE.Group();
    const eyeball = new THREE.Mesh(cubeGeometry, cubeMaterial);
    root.add(eyeball);
    root.add(new THREE.LineSegments(edgeGeometry, edgeMaterial));

    const bezel = new THREE.Mesh(bezelGeometry, bezelMaterial);
    bezel.position.set(0, 0, 0.525);
    root.add(bezel);

    const redPupil = new THREE.Mesh(pupilGeometry, pupilMaterial);
    redPupil.position.set(0, 0, 0.61);
    root.add(redPupil);

    const glint = new THREE.Mesh(glintGeometry, glintMaterial);
    glint.position.set(-0.085, 0.09, 0.69);
    root.add(glint);

    root.visible = false;
    scene.add(root);
    eyes.push({ root, phase: index * (Math.PI * 2 / 3), home: new THREE.Vector3() });
  }

  const queue = [];
  let active = null;
  let elapsed = 0;

  function hideEyes() {
    eyes.forEach(eye => {
      eye.root.visible = false;
      eye.root.scale.setScalar(1);
      eye.root.rotation.set(0, 0, 0);
    });
  }

  function startNext() {
    if (active || !queue.length) return;
    active = queue.shift();
    elapsed = 0;
    const target = active.target;
    eyes.forEach((eye, index) => {
      const angle = eye.phase;
      eye.home.set(
        target.x + Math.cos(angle) * 0.9,
        target.y + 0.5 + (index === 1 ? 0.18 : 0),
        target.z + Math.sin(angle) * 0.9
      );
      eye.root.position.set(
        target.x + Math.cos(angle) * 2.7,
        target.y + 2.2 + index * 0.22,
        target.z + Math.sin(angle) * 2.7
      );
      eye.root.visible = true;
      eye.root.scale.setScalar(0.05);
    });
  }

  function enqueue(target, place, animateTask) {
    const point = target && target.isVector3
      ? target
      : new THREE.Vector3(Number(target?.x) || 0, Number(target?.y) || 0, Number(target?.z) || 0);
    const task = {
      target: point,
      place: typeof place === 'function' ? place : () => {},
      animate: typeof animateTask === 'function' ? animateTask : null,
      placed: false,
      workCompleted: false
    };
    queue.push(task);
    startNext();
    return task;
  }

  function cancel(task) {
    if (!task) return false;
    const queuedIndex = queue.indexOf(task);
    if (queuedIndex >= 0) {
      queue.splice(queuedIndex, 1);
      return true;
    }
    if (active !== task) return false;
    active = null;
    elapsed = 0;
    hideEyes();
    startNext();
    return true;
  }

  function faceWorkArea(root, target, roll = 0) {
    const dx = target.x - root.position.x;
    const dy = target.y - root.position.y;
    const dz = target.z - root.position.z;
    const horizontal = Math.hypot(dx, dz);
    // The pupil is on local +Z, so this rotation points it at the task target.
    root.rotation.set(
      -Math.atan2(dy, Math.max(horizontal, 0.001)),
      Math.atan2(dx, dz),
      roll
    );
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
        target.x + Math.cos(eye.phase) * 0.9,
        target.y + 0.5 + (index === 1 ? 0.18 : 0),
        target.z + Math.sin(eye.phase) * 0.9
      );
      eye.home.copy(destination);
      const start = new THREE.Vector3(
        target.x + Math.cos(eye.phase) * 2.7,
        target.y + 2.2 + index * 0.22,
        target.z + Math.sin(eye.phase) * 2.7
      );

      if (elapsed <= approachDuration) {
        eye.root.position.lerpVectors(start, destination, eased);
        eye.root.scale.setScalar(0.05 + 0.95 * eased);
        faceWorkArea(eye.root, target);
      } else if (elapsed <= approachDuration + workDuration) {
        const workProgress = THREE.MathUtils.clamp((elapsed - approachDuration) / workDuration, 0, 1);
        if (active.animate) active.animate(workProgress);
        if (workProgress >= 1) active.workCompleted = true;
        const orbit = elapsed * 1.15 + eye.phase;
        eye.root.position.set(
          target.x + Math.cos(orbit) * 0.9,
          target.y + 0.5 + hover,
          target.z + Math.sin(orbit) * 0.9
        );
        eye.root.scale.setScalar(1 + Math.sin(elapsed * 8 + eye.phase) * 0.035);
        faceWorkArea(eye.root, target, Math.sin(elapsed * 4 + eye.phase) * 0.045);
      } else {
        if (!active.workCompleted) {
          active.workCompleted = true;
          if (active.animate) active.animate(1);
        }
        const leaveT = THREE.MathUtils.clamp((elapsed - approachDuration - workDuration) / leaveDuration, 0, 1);
        const easedLeave = leaveT * leaveT * (3 - 2 * leaveT);
        const end = new THREE.Vector3(
          target.x + Math.cos(eye.phase) * 2.7,
          target.y + 2.2 + index * 0.22,
          target.z + Math.sin(eye.phase) * 2.7
        );
        eye.root.position.lerpVectors(eye.home, end, easedLeave);
        eye.root.scale.setScalar(1 - easedLeave);
        faceWorkArea(eye.root, target);
      }
    });

    if (!active.placed && elapsed >= approachDuration) {
      active.placed = true;
      try { active.place(); } catch (error) { console.error('Не удалось разместить экспонат:', error); }
    }

    if (elapsed >= total) {
      hideEyes();
      active = null;
      startNext();
    }
  }

  return { enqueue, cancel, update };
}

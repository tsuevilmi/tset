import * as THREE from 'three';

/**
 * Firebase Realtime Database multiplayer service.
 * Все зависимости от игрового состояния поступают через параметры createMultiplayerSystem.
 */
export function createMultiplayerSystem({
  scene,
  isMobile,
  getPlayerNickname,
  getGameStarted,
  getLocalState,
  onRemotePlayersSnapshot = () => {},
  worldBounds
}) {
const MULTIPLAYER_CONFIG = {
  apiKey: 'AIzaSyBGogxN_kBxvBDWxXYTvr-G4jU8NsM05J8',
  authDomain: 'art-gallery-multiplayer.firebaseapp.com',
  databaseURL: 'https://art-gallery-multiplayer-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'art-gallery-multiplayer',
  storageBucket: 'art-gallery-multiplayer.firebasestorage.app',
  messagingSenderId: '779471181544',
  appId: '1:779471181544:web:a15633f5c1ac28d57bdb5d',
  room: 'main-gallery'
};

function createPlayerSessionId() {
  return (window.crypto && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID()
    : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
function getPlayerSessionId() {
  const storageKey = 'gallery_player_session_id';
  try {
    let id = sessionStorage.getItem(storageKey);
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
      id = createPlayerSessionId();
      sessionStorage.setItem(storageKey, id);
    }
    return id;
  } catch (error) {
    console.info('Не удалось сохранить ID вкладки; используется временный ID:', error);
    return createPlayerSessionId();
  }
}
const playerId = getPlayerSessionId();
let playerColor = '#' + new THREE.Color().setHSL(Math.random(), 0.86, 0.56).getHexString();
const remotePlayers = new Map();
let multiplayerApp = null;
let multiplayerAuth = null;
let multiplayerDatabase = null;
let multiplayerDbModule = null;
let multiplayerPlayerRef = null;
let multiplayerPlayersRef = null;
let multiplayerUnsubscribePlayers = null;
let multiplayerConnected = false;
let multiplayerSending = false;
let multiplayerSendAccumulator = 0;
let multiplayerLastSentAt = 0;
let multiplayerLastSent = null;
let MULTIPLAYER_SEND_INTERVAL = 0.20;
let multiplayerPresenceIds = new Set();
let multiplayerPresenceSynced = false;
let multiplayerPageLeaving = false;
let multiplayerConnectPromise = null;
let multiplayerReconnectTimer = null;
let multiplayerReconnectAttempt = 0;
// onDisconnect обычно удаляет запись сразу; lastSeen служит страховкой для старых/зависших записей.
const MULTIPLAYER_STALE_AFTER_MS = 60000;
let multiplayerHeartbeatTimer = null;
let multiplayerServerOffsetUnsubscribe = null;
let multiplayerServerTimeOffset = 0;
let multiplayerForcePending = false;
const multiplayerStatusEl = document.getElementById('multiplayerStatus');

function setMultiplayerStatus(message, visible = true) {
  if (!multiplayerStatusEl) return;
  multiplayerStatusEl.textContent = message;
  multiplayerStatusEl.style.display = visible ? 'block' : 'none';
}
function refreshOnlinePlayerCount() {
  if (!multiplayerConnected || !multiplayerPresenceSynced) return;
  setMultiplayerStatus(`ОНЛАЙН · ИГРОКОВ: ${multiplayerPresenceIds.size + 1}`);
}

function setStickmanSegment(parent, from, to, radius, material) {
  const a = new THREE.Vector3(from[0], from[1], from[2]);
  const b = new THREE.Vector3(to[0], to[1], to[2]);
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 7), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  // Сетевые аватары декоративные: им не нужны отдельные проходы теней.
  mesh.castShadow = false;
  parent.add(mesh);
  return mesh;
}

function makePlayerNameSprite(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 38px Courier New';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const safeName = String(name || 'Player').slice(0, 20);
  const textWidth = Math.min(470, ctx.measureText(safeName).width + 54);
  const x = (canvas.width - textWidth) / 2;
  const y = 24;
  const h = 80;
  const r = 18;
  ctx.fillStyle = 'rgba(248,246,241,0.94)';
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + textWidth, y, x + textWidth, y + h, r);
  ctx.arcTo(x + textWidth, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + textWidth, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(154,128,92,0.88)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#292621';
  ctx.fillText(safeName.toUpperCase(), canvas.width / 2, canvas.height / 2 + 1, 450);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true, sizeAttenuation: true });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(0, 2.18, 0);
  sprite.scale.set(Math.max(1.15, Math.min(2.55, textWidth / 190)), 0.38, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function createStickman(id, nickname, color) {
  const root = new THREE.Group();
  const paint = new THREE.Color(/^#[0-9a-f]{6}$/i.test(color || '') ? color : playerColor);
  const bodyMat = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.7, emissive: paint, emissiveIntensity: 0.12 });
  const jointMat = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.65, emissive: paint, emissiveIntensity: 0.1 });
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.62, 0);
  root.add(headPivot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), bodyMat);
  head.castShadow = false;
  headPivot.add(head);

  // Normal face.
  const normalFace = new THREE.Group();
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x171717 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), eyeMat);
    eye.position.set(side * 0.065, 0.025, -0.164);
    normalFace.add(eye);
  }
  headPivot.add(normalFace);

  // The nightmare face is a local visual overlay; it does not change player state.
  const nightmareFace = new THREE.Group();
  const nightmareEyeMat = new THREE.MeshBasicMaterial({ color: 0xff1738 });
  const nightmareMouthMat = new THREE.MeshBasicMaterial({ color: 0x100005 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), nightmareEyeMat);
    eye.position.set(side * 0.065, 0.025, -0.174);
    nightmareFace.add(eye);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.018), nightmareMouthMat);
  mouth.position.set(0, -0.075, -0.17);
  nightmareFace.add(mouth);
  for (const side of [-1, 1]) {
    const fang = new THREE.Mesh(
      new THREE.ConeGeometry(0.014, 0.05, 5),
      new THREE.MeshBasicMaterial({ color: 0xf4dce0 })
    );
    fang.position.set(side * 0.035, -0.086, -0.184);
    fang.rotation.x = Math.PI;
    nightmareFace.add(fang);
  }
  nightmareFace.visible = false;
  headPivot.add(nightmareFace);

  setStickmanSegment(root, [0, 1.42, 0], [0, 0.82, 0], 0.055, bodyMat);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.035, 1.36, 0);
  root.add(leftArm);
  setStickmanSegment(leftArm, [0, 0, 0], [-0.38, -0.28, 0], 0.042, jointMat);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.035, 1.36, 0);
  root.add(rightArm);
  setStickmanSegment(rightArm, [0, 0, 0], [0.38, -0.28, 0], 0.042, jointMat);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.075, 0.82, 0);
  root.add(leftLeg);
  setStickmanSegment(leftLeg, [0, 0, 0], [-0.12, -0.70, 0], 0.052, jointMat);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.075, 0.82, 0);
  root.add(rightLeg);
  setStickmanSegment(rightLeg, [0, 0, 0], [0.12, -0.70, 0], 0.052, jointMat);

  // Небольшая катушка в правой руке: видна другим игрокам, когда владелец поднял плёнку.
  const heldReel = new THREE.Group();
  const heldReelBodyMat = new THREE.MeshStandardMaterial({ color: 0x34363c, roughness: 0.55, metalness: 0.55 });
  const heldReelHubMat = new THREE.MeshStandardMaterial({ color: 0xb18a54, roughness: 0.42, metalness: 0.65 });
  const heldReelDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.045, 20), heldReelBodyMat);
  heldReelDisk.rotation.x = Math.PI / 2;
  heldReel.add(heldReelDisk);
  const heldReelRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 6, 20), heldReelHubMat);
  heldReelRing.position.z = 0.027;
  heldReel.add(heldReelRing);
  const heldReelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.055, 14), heldReelHubMat);
  heldReelHub.rotation.x = Math.PI / 2;
  heldReelHub.position.z = 0.03;
  heldReel.add(heldReelHub);
  heldReel.position.set(0.43, 1.06, -0.08);
  heldReel.rotation.y = -0.35;
  heldReel.visible = false;
  root.add(heldReel);

  const nameSprite = makePlayerNameSprite(nickname);
  root.add(nameSprite);
  root.userData.playerId = id;
  scene.add(root);

  return {
    root,
    color,
    nickname,
    targetPosition: new THREE.Vector3(0, 0, 0),
    targetYaw: 0,
    targetWheelchairYaw: null,
    lastSeen: performance.now(),
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    headPivot,
    normalFace,
    nightmareFace,
    targetNightmare: false,
    bodyMat,
    jointMat,
    nameSprite,
    heldReel,
    targetPitch: 0,
    targetRunning: false,
    targetSitting: false,
    targetBenchIndex: -1,
    targetSeatIndex: -1,
    walkClock: Math.random() * Math.PI * 2
  };
}

function updateRemotePlayer(data) {
  if (!data || !data.id || data.id === playerId) return;
  const id = String(data.id).slice(0, 80);
  const nickname = String(data.nickname || 'Player').replace(/[<>]/g, '').slice(0, 20) || 'Player';
  const color = /^#[0-9a-f]{6}$/i.test(String(data.color || '')) ? String(data.color) : '#e5b35b';
  const x = Number(data.x), z = Number(data.z), y = Number(data.y), rotation = Number(data.yaw);
  const remotePitch = Number(data.pitch);
  const remoteWheelchairYaw = data.wheelchairYaw !== null && data.wheelchairYaw !== undefined
    ? Number(data.wheelchairYaw)
    : NaN;
  // Не создаём аватар из неполного Broadcast-сообщения.
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  let avatar = remotePlayers.get(id);
  if (!avatar) {
    avatar = createStickman(id, nickname, color);
    remotePlayers.set(id, avatar);
  } else if (avatar.nickname !== nickname) {
    avatar.nickname = nickname;
    const oldMaterial = avatar.nameSprite.material;
    const oldTexture = oldMaterial.map;
    avatar.root.remove(avatar.nameSprite);
    oldMaterial.dispose();
    if (oldTexture) oldTexture.dispose();
    avatar.nameSprite = makePlayerNameSprite(nickname);
    avatar.root.add(avatar.nameSprite);
  }

  avatar.targetPosition.set(
    THREE.MathUtils.clamp(x, worldBounds.minX, worldBounds.maxX),
    THREE.MathUtils.clamp(Number.isFinite(y) ? y : 0, 0, worldBounds.maxY),
    THREE.MathUtils.clamp(z, worldBounds.minZ, worldBounds.maxZ)
  );
  if (Number.isFinite(rotation)) avatar.targetYaw = rotation;
  avatar.targetWheelchairYaw = Number.isFinite(remoteWheelchairYaw) ? remoteWheelchairYaw : null;
  avatar.lastSeen = performance.now();
  if (avatar.color !== color) {
    const nextColor = new THREE.Color(color);
    avatar.bodyMat.color.copy(nextColor); avatar.bodyMat.emissive.copy(nextColor);
    avatar.jointMat.color.copy(nextColor); avatar.jointMat.emissive.copy(nextColor);
    avatar.color = color;
  }
  avatar.targetPitch = Number.isFinite(remotePitch) ? THREE.MathUtils.clamp(remotePitch, -1.35, 1.35) : 0;
  avatar.targetNightmare = !!data.nightmare;
  avatar.normalFace.visible = !avatar.targetNightmare;
  avatar.nightmareFace.visible = avatar.targetNightmare;
  avatar.heldReel.visible = !!(data.heldFilm && data.heldFilm.active !== false);
  avatar.targetRunning = !!data.running;
  avatar.targetSitting = !!data.sitting;
  avatar.targetBenchIndex = Number.isInteger(Number(data.benchIndex)) ? Number(data.benchIndex) : -1;
  avatar.targetSeatIndex = Number.isInteger(Number(data.seatIndex)) ? Number(data.seatIndex) : -1;
  // Broadcast обновляет только координаты; состав комнаты и счётчик берутся из Presence.
  refreshOnlinePlayerCount();
}

function removeRemotePlayer(id) {
  const avatar = remotePlayers.get(id);
  if (!avatar) return;
  scene.remove(avatar.root);
  avatar.root.traverse(object => {
    if (object.geometry && object.geometry.dispose) object.geometry.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(material => {
        if (material.map) material.map.dispose();
        material.dispose();
      });
    }
  });
  remotePlayers.delete(id);
  refreshOnlinePlayerCount();
}

// Список участников берём из серверного Presence snapshot.
// Ключ Presence — ID вкладки, поэтому даже несколько метаданных одного ключа считаются одним игроком.
function getLocalPlayerPayload() {
  const state = getLocalState();
  return {
    id: playerId,
    owner: multiplayerAuth && multiplayerAuth.currentUser ? multiplayerAuth.currentUser.uid : null,
    nickname: getPlayerNickname(),
    color: playerColor,
    ...state
  };
}

async function loadFirebaseModules() {
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [appModule, authModule, dbModule] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-auth.js'),
    import(base + 'firebase-database.js')
  ]);
  return { appModule, authModule, dbModule };
}

function withFirebaseTimeout(promise, label, timeoutMs = 12000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(`${label}: превышено время ожидания (${Math.round(timeoutMs / 1000)} с)`)), timeoutMs);
    })
  ]).finally(() => window.clearTimeout(timer));
}

function waitForFirebaseConnection(dbModule, database, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const connectedRef = dbModule.ref(database, '.info/connected');
    let settled = false;
    let unsubscribe = null;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (unsubscribe) unsubscribe();
      if (error) reject(error); else resolve();
    };
    const timer = window.setTimeout(() => finish(new Error('Realtime Database не отвечает. Проверьте сеть и доступ к Firebase.')), timeoutMs);
    unsubscribe = dbModule.onValue(connectedRef, snapshot => {
      if (snapshot.val() === true) finish();
    }, error => finish(error));
  });
}


async function sendLocalPlayerState(force = false) {
  if (!multiplayerPlayerRef || !multiplayerConnected || !getGameStarted()) return;
  if (multiplayerSending) {
    if (force) multiplayerForcePending = true;
    return;
  }
  const payload = getLocalPlayerPayload();
  const now = performance.now();
  const previous = multiplayerLastSent;
  const heldFilmSignature = JSON.stringify(payload.heldFilm || null);
  const cinemaSignature = JSON.stringify(payload.cinema || null);
  const filmThief = payload.filmThief && payload.filmThief.active
    ? {
        active: true,
        mode: payload.filmThief.mode || 'chasing',
        x: Math.round(Number(payload.filmThief.x || 0) * 2) / 2,
        y: Math.round(Number(payload.filmThief.y || 0) * 2) / 2,
        z: Math.round(Number(payload.filmThief.z || 0) * 2) / 2
      }
    : null;
  const filmThiefSignature = JSON.stringify(filmThief);
  const moved = !previous ||
    Math.abs(payload.x - previous.x) > 0.04 ||
    Math.abs(payload.y - previous.y) > 0.04 ||
    Math.abs(payload.z - previous.z) > 0.04 ||
    Math.abs(Math.atan2(Math.sin(payload.yaw - previous.yaw), Math.cos(payload.yaw - previous.yaw))) > 0.04 ||
    Math.abs(payload.pitch - (previous.pitch || 0)) > 0.035 ||
    (Number.isFinite(payload.wheelchairYaw) !== Number.isFinite(previous.wheelchairYaw)) ||
    (Number.isFinite(payload.wheelchairYaw) && Math.abs(Math.atan2(Math.sin(payload.wheelchairYaw - previous.wheelchairYaw), Math.cos(payload.wheelchairYaw - previous.wheelchairYaw))) > 0.035) ||
    payload.sitting !== previous.sitting || payload.running !== previous.running || payload.benchIndex !== previous.benchIndex || payload.seatIndex !== previous.seatIndex ||
    heldFilmSignature !== previous.heldFilmSignature ||
    cinemaSignature !== previous.cinemaSignature ||
    filmThiefSignature !== previous.filmThiefSignature ||
    !!payload.nightmare !== !!previous.nightmare;
  if (!force && !moved && now - multiplayerLastSentAt < 1800) return;
  multiplayerLastSent = {
    x: payload.x, y: payload.y, z: payload.z, yaw: payload.yaw, pitch: payload.pitch,
    wheelchairYaw: payload.wheelchairYaw, sitting: payload.sitting, running: payload.running,
    benchIndex: payload.benchIndex, seatIndex: payload.seatIndex,
    heldFilmSignature, cinemaSignature, filmThiefSignature,
    nightmare: !!payload.nightmare
  };
  multiplayerLastSentAt = now;
  multiplayerSending = true;
  try {
    if (!multiplayerDbModule) throw new Error('Firebase Database SDK ещё не инициализирован');
    const updatePayload = {
      ...payload,
      lastSeen: multiplayerDbModule.serverTimestamp()
    };
    // Время обновления проекции ставится сервером Firebase: часы устройств могут расходиться.
    if (payload.cinema && payload.cinema.active) {
      updatePayload.cinema = { ...payload.cinema, updatedAt: multiplayerDbModule.serverTimestamp() };
    }
    await multiplayerDbModule.update(multiplayerPlayerRef, updatePayload);
  } catch (error) {
    console.warn('Firebase: не удалось отправить позицию:', error);
    setMultiplayerStatus(`ОШИБКА ОТПРАВКИ · ${String(error.message || error).slice(0, 100)}`);
  } finally {
    multiplayerSending = false;
    if (multiplayerForcePending) {
      multiplayerForcePending = false;
      queueMicrotask(() => void sendLocalPlayerState(true));
    }
  }
}

function updateRemoteAvatars(dt) {
  for (const avatar of remotePlayers.values()) {
    // Коляска быстро перемещается и получает более частые сетевые обновления,
    // поэтому её пассажира интерполируем чуть энергичнее, чтобы не было отставания.
    const blend = 1 - Math.exp(-Math.max(0, dt) * (avatar.targetBenchIndex === -2 ? 18 : 10));
    const distanceToTargetSq = avatar.root.position.distanceToSquared(avatar.targetPosition);
    avatar.root.position.lerp(avatar.targetPosition, blend);
    const angleDelta = Math.atan2(Math.sin(avatar.targetYaw - avatar.root.rotation.y), Math.cos(avatar.targetYaw - avatar.root.rotation.y));
    avatar.root.rotation.y += angleDelta * blend;
    avatar.headPivot.rotation.x += (avatar.targetPitch - avatar.headPivot.rotation.x) * blend;
    // Походка определяется реальным перемещением, а не только нажатием Shift.
    const moved = distanceToTargetSq > 0.0004;
    const gaitSpeed = avatar.targetRunning ? 13 : 8;
    avatar.walkClock += dt * (moved ? gaitSpeed : 2.0);
    const phase = avatar.walkClock;
    const gait = moved ? Math.sin(phase) * (avatar.targetRunning ? 0.48 : 0.30) : 0;

    if (avatar.targetSitting) {
      // Ноги сгибаются вперёд в тазобедренных суставах, а не разводятся в стороны.
      // Небольшой наклон рук вперёд создаёт спокойную сидячую позу.
      avatar.leftArm.rotation.x += (-0.16 - avatar.leftArm.rotation.x) * blend;
      avatar.rightArm.rotation.x += (-0.16 - avatar.rightArm.rotation.x) * blend;
      avatar.leftArm.rotation.z += (0 - avatar.leftArm.rotation.z) * blend;
      avatar.rightArm.rotation.z += (0 - avatar.rightArm.rotation.z) * blend;
      avatar.leftLeg.rotation.x += (1.12 - avatar.leftLeg.rotation.x) * blend;
      avatar.rightLeg.rotation.x += (1.12 - avatar.rightLeg.rotation.x) * blend;
      avatar.leftLeg.rotation.z += (0 - avatar.leftLeg.rotation.z) * blend;
      avatar.rightLeg.rotation.z += (0 - avatar.rightLeg.rotation.z) * blend;
    } else {
      // Вперёд-назад вращаем конечности вокруг оси X; Z оставляем для естественного
      // небольшого покачивания рук, чтобы ноги не разъезжались в стороны.
      const armSwing = gait * 0.85;
      const legSwing = gait * (avatar.targetRunning ? 1.0 : 0.82);
      avatar.leftArm.rotation.x += (armSwing - avatar.leftArm.rotation.x) * blend;
      avatar.rightArm.rotation.x += (-armSwing - avatar.rightArm.rotation.x) * blend;
      avatar.leftLeg.rotation.x += (-legSwing - avatar.leftLeg.rotation.x) * blend;
      avatar.rightLeg.rotation.x += (legSwing - avatar.rightLeg.rotation.x) * blend;
      avatar.leftArm.rotation.z += (0 - avatar.leftArm.rotation.z) * blend;
      avatar.rightArm.rotation.z += (0 - avatar.rightArm.rotation.z) * blend;
      avatar.leftLeg.rotation.z += (0 - avatar.leftLeg.rotation.z) * blend;
      avatar.rightLeg.rotation.z += (0 - avatar.rightLeg.rotation.z) * blend;
    }
  }
}

function syncRemotePlayersFromFirebase(snapshot) {
  const data = snapshot && snapshot.val ? (snapshot.val() || {}) : {};
  const seen = new Set();
  const staleIds = [];
  const remoteRecords = [];
  const now = Date.now();

  for (const [id, player] of Object.entries(data)) {
    if (!player || id === playerId) continue;
    const lastSeen = Number(player.lastSeen);
    const hasPosition = Number.isFinite(Number(player.x)) && Number.isFinite(Number(player.z));
    // Старые записи без lastSeen, записи без координат и записи без heartbeat
    // больше минуты не считаем онлайн.
    if (!hasPosition || !Number.isFinite(lastSeen) || now - lastSeen > MULTIPLAYER_STALE_AFTER_MS) {
      staleIds.push(id);
      continue;
    }
    seen.add(id);
    updateRemotePlayer({ ...player, id });
    const record = { ...player, id };
    if (record.cinema && record.cinema.active) {
      const updatedAt = Number(record.cinema.updatedAt);
      record.cinema = {
        ...record.cinema,
        elapsedAtReceiveMs: Number.isFinite(updatedAt)
          ? Math.max(0, now + multiplayerServerTimeOffset - updatedAt)
          : 0,
        receivedAtPerformance: performance.now()
      };
    }
    remoteRecords.push(record);
  }

  try { onRemotePlayersSnapshot(remoteRecords); }
  catch (error) { console.warn('Cinema multiplayer snapshot callback failed:', error); }

  multiplayerPresenceIds = seen;
  multiplayerPresenceSynced = true;

  for (const id of Array.from(remotePlayers.keys())) {
    if (!seen.has(id)) removeRemotePlayer(id);
  }

  // Удаляем просроченные записи в базе. Правило RTDB ниже разрешает удалять
  // только записи без lastSeen (legacy) либо с heartbeat старше порога.
  if (multiplayerDbModule && multiplayerDatabase && staleIds.length) {
    for (const id of staleIds) {
      const staleRef = multiplayerDbModule.ref(
        multiplayerDatabase,
        `rooms/${MULTIPLAYER_CONFIG.room}/players/${id}`
      );
      multiplayerDbModule.remove(staleRef).catch(error => {
        console.warn('Firebase: не удалось очистить устаревшую запись игрока:', id, error);
      });
    }
  }

  refreshOnlinePlayerCount();
}

async function connectMultiplayer() {
  if (!getGameStarted() || multiplayerPageLeaving || multiplayerConnected) return;
  if (multiplayerConnectPromise) return multiplayerConnectPromise;
  multiplayerConnectPromise = (async () => {
    try {
      setMultiplayerStatus('FIREBASE · ЗАГРУЗКА МОДУЛЕЙ…');
      const { appModule, authModule, dbModule } = await withFirebaseTimeout(loadFirebaseModules(), 'Загрузка SDK Firebase', 15000);
      if (!getGameStarted() || multiplayerPageLeaving) return;
      multiplayerDbModule = dbModule;
      if (!multiplayerApp) multiplayerApp = appModule.initializeApp(MULTIPLAYER_CONFIG);
      if (!multiplayerAuth) multiplayerAuth = authModule.getAuth(multiplayerApp);
      if (!multiplayerDatabase) multiplayerDatabase = dbModule.getDatabase(multiplayerApp);
      if (!multiplayerAuth.currentUser) {
        setMultiplayerStatus('FIREBASE · АНОНИМНАЯ АВТОРИЗАЦИЯ…');
        await withFirebaseTimeout(authModule.signInAnonymously(multiplayerAuth), 'Авторизация Firebase', 15000);
      }
      if (!getGameStarted() || multiplayerPageLeaving) return;

      setMultiplayerStatus('FIREBASE · ОЖИДАНИЕ СОЕДИНЕНИЯ С БАЗОЙ…');
      if (typeof dbModule.goOnline === 'function') dbModule.goOnline(multiplayerDatabase);
      await waitForFirebaseConnection(dbModule, multiplayerDatabase, 12000);
      if (!getGameStarted() || multiplayerPageLeaving) return;

      multiplayerPlayerRef = dbModule.ref(multiplayerDatabase, `rooms/${MULTIPLAYER_CONFIG.room}/players/${playerId}`);
      multiplayerPlayersRef = dbModule.ref(multiplayerDatabase, `rooms/${MULTIPLAYER_CONFIG.room}/players`);
      if (multiplayerServerOffsetUnsubscribe) multiplayerServerOffsetUnsubscribe();
      multiplayerServerOffsetUnsubscribe = dbModule.onValue(
        dbModule.ref(multiplayerDatabase, '.info/serverTimeOffset'),
        snapshot => { multiplayerServerTimeOffset = Number(snapshot.val()) || 0; }
      );
      setMultiplayerStatus('FIREBASE · РЕГИСТРАЦИЯ ИГРОКА…');
      await withFirebaseTimeout(dbModule.set(multiplayerPlayerRef, {
        ...getLocalPlayerPayload(),
        lastSeen: dbModule.serverTimestamp()
      }), 'Запись игрока в базу', 12000);
      await dbModule.onDisconnect(multiplayerPlayerRef).remove();
      if (multiplayerUnsubscribePlayers) multiplayerUnsubscribePlayers();
      multiplayerUnsubscribePlayers = dbModule.onValue(multiplayerPlayersRef, syncRemotePlayersFromFirebase, error => {
        console.error('Firebase listener error:', error);
        setMultiplayerStatus(`ОШИБКА FIREBASE · ${String(error.message || error).slice(0, 110)}`);
      });
      multiplayerConnected = true;
      multiplayerReconnectAttempt = 0;
      multiplayerPresenceSynced = true;
      setMultiplayerStatus('ОНЛАЙН · СИНХРОНИЗАЦИЯ ИГРОКОВ…');
      await sendLocalPlayerState(true);
      if (multiplayerHeartbeatTimer) window.clearInterval(multiplayerHeartbeatTimer);
      // Независимый heartbeat: не полагаемся только на игровой render loop.
      multiplayerHeartbeatTimer = window.setInterval(() => {
        if (getGameStarted() && multiplayerConnected && !multiplayerPageLeaving) void sendLocalPlayerState(true);
      }, 8000);
      refreshOnlinePlayerCount();
    } catch (error) {
      multiplayerConnected = false;
      multiplayerPresenceSynced = false;
      console.error('Firebase multiplayer connection failed:', error);
      const detail = String(error && (error.message || error.code) || error);
      setMultiplayerStatus(`FIREBASE: ${detail.slice(0, 145)}`);
      if (getGameStarted() && !multiplayerPageLeaving && !multiplayerReconnectTimer) {
        const delays = [3000, 6000, 12000, 20000, 30000];
        const delay = delays[Math.min(multiplayerReconnectAttempt++, delays.length - 1)];
        multiplayerReconnectTimer = window.setTimeout(() => {
          multiplayerReconnectTimer = null;
          void connectMultiplayer();
        }, delay);
      }
    }
  })().finally(() => { multiplayerConnectPromise = null; });
  return multiplayerConnectPromise;
}

function tickMultiplayer(dt) {
  updateRemoteAvatars(dt);
  if (!multiplayerConnected || !getGameStarted()) return;
  const participantCount = remotePlayers.size + 1;
  const localState = getLocalState() || {};
  const ridingWheelchair = localState.benchIndex === -2;
  const sendInterval = ridingWheelchair
    ? 0.075
    : (participantCount >= 6 ? 0.4 : participantCount >= 4 ? 0.3 : MULTIPLAYER_SEND_INTERVAL);
  multiplayerSendAccumulator += dt;
  if (multiplayerSendAccumulator >= sendInterval) {
    multiplayerSendAccumulator %= sendInterval;
    void sendLocalPlayerState(false);
  }
}

function cleanupMultiplayerConnection() {
  if (multiplayerPageLeaving) return;
  multiplayerPageLeaving = true;
  if (multiplayerReconnectTimer) window.clearTimeout(multiplayerReconnectTimer);
  multiplayerReconnectTimer = null;
  if (multiplayerHeartbeatTimer) window.clearInterval(multiplayerHeartbeatTimer);
  multiplayerHeartbeatTimer = null;
  if (multiplayerUnsubscribePlayers) multiplayerUnsubscribePlayers();
  multiplayerUnsubscribePlayers = null;
  if (multiplayerServerOffsetUnsubscribe) multiplayerServerOffsetUnsubscribe();
  multiplayerServerOffsetUnsubscribe = null;

  // Быстро удаляем свою запись при обычном выходе; onDisconnect остаётся
  // резервным механизмом на случай закрытия/потери сети без выполнения JS.
  if (multiplayerPlayerRef && multiplayerDbModule) {
    multiplayerDbModule.remove(multiplayerPlayerRef).catch(error => {
      console.info('Firebase: выход будет завершён через onDisconnect:', error);
    });
  }

  multiplayerConnected = false;
  multiplayerPresenceSynced = false;
  multiplayerPresenceIds = new Set();
}

window.addEventListener('pagehide', cleanupMultiplayerConnection);
window.addEventListener('beforeunload', cleanupMultiplayerConnection);
window.addEventListener('pageshow', event => {
  if (event.persisted && getGameStarted()) {
    multiplayerPageLeaving = false;
    void connectMultiplayer();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && getGameStarted() && multiplayerConnected) void sendLocalPlayerState(true);
});


  return { remotePlayers, connectMultiplayer, tickMultiplayer, cleanupMultiplayerConnection, publishLocalState: () => void sendLocalPlayerState(true), playerId, playerColor };
}

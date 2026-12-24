import * as THREE from 'three';
import { loadGalleryData } from './data.js';
import { createMinimap } from './minimap.js';
import { createMultiplayerSystem } from './multiplayer.js';
import { createBuilders } from './builders.js';
import { installCheats } from './cheats.js';

const loadingEl = document.getElementById('loading');
const nightmareTimerElement = document.getElementById('nightmareTimer');
const nightmareStaminaElement = document.getElementById('nightmareStamina');
const nightmareStaminaFill = document.getElementById('nightmareStaminaFill');
const nightmareJumpscareElement = document.getElementById('nightmareJumpscare');
const { GALLERY, paintings, MOVIES } = await loadGalleryData();

/* =========================================================
   ДЕТЕКТ МОБИЛКИ
   ========================================================= */
const isMobile = (() => {
  const ua = navigator.userAgent || '';
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const small = window.innerWidth < 900;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(ua) || (touch && small);
})();
// A phone is not automatically a low-power device. Keep a high-quality render
// path on modern phones and reserve the conservative path for genuinely weak hardware.
const deviceCores = Number(navigator.hardwareConcurrency || 0);
const deviceMemory = Number(navigator.deviceMemory || 0);
const isLowPowerDevice =
  (deviceCores > 0 && deviceCores <= 4) ||
  (deviceMemory > 0 && deviceMemory <= 3);
const MAX_RENDER_PIXEL_RATIO = isMobile
  ? (isLowPowerDevice ? 1.25 : 1.6)
  : (isLowPowerDevice ? 1.25 : 1.5);
const MIN_MOBILE_PIXEL_RATIO = Math.min(MAX_RENDER_PIXEL_RATIO, isLowPowerDevice ? 0.85 : 1.0);
if (isMobile) document.body.classList.add('mobile');

// Mobile browsers allow true immersive mode only after a user gesture.
// Try it on game entry and keep a manual toggle available at all times.
const mobileFullscreenButton = document.getElementById('mobileFullscreenToggle');
const mobileFullscreenNote = document.getElementById('mobileFullscreenNote');
function isPageFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function showFullscreenNote(message) {
  if (!mobileFullscreenNote) return;
  mobileFullscreenNote.textContent = message;
  mobileFullscreenNote.classList.add('show');
}
function syncMobileFullscreenButton() {
  if (!mobileFullscreenButton) return;
  const active = isPageFullscreen();
  mobileFullscreenButton.classList.toggle('active', active);
  mobileFullscreenButton.textContent = active ? '⛶ EXIT' : '⛶ FULL';
  mobileFullscreenButton.setAttribute('aria-pressed', String(active));
  if (active && mobileFullscreenNote) mobileFullscreenNote.classList.remove('show');
}
function enterMobileFullscreen() {
  if (!isMobile || isPageFullscreen()) return;
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request) {
    showFullscreenNote('На iPhone откройте меню «Поделиться» → «На экран Домой», затем запускайте галерею с появившейся иконки. Так она откроется без панели Safari.');
    return;
  }
  try {
    let result;
    if (root.requestFullscreen) {
      try { result = root.requestFullscreen({ navigationUI: 'hide' }); }
      catch (_) { result = root.requestFullscreen(); }
    } else {
      result = root.webkitRequestFullscreen();
    }
    if (result && typeof result.catch === 'function') {
      result.catch(err => {
        console.info('Полноэкранный режим не разрешён:', err);
        showFullscreenNote('Браузер не разрешил полный экран. Запустите галерею с ярлыка «На экран Домой» или проверьте настройки браузера.');
      });
    }
  } catch (err) {
    console.info('Полноэкранный режим недоступен:', err);
    showFullscreenNote('Полный экран недоступен в этом браузере. Добавьте галерею на главный экран и откройте её оттуда.');
  }
}
function exitMobileFullscreen() {
  try {
    if (document.exitFullscreen && document.fullscreenElement) document.exitFullscreen();
    else if (document.webkitExitFullscreen && document.webkitFullscreenElement) document.webkitExitFullscreen();
  } catch (err) {
    console.info('Не удалось выйти из полноэкранного режима:', err);
  }
}
if (mobileFullscreenButton) {
  mobileFullscreenButton.addEventListener('click', () => {
    if (isPageFullscreen()) exitMobileFullscreen();
    else enterMobileFullscreen();
  });
  document.addEventListener('fullscreenchange', syncMobileFullscreenButton);
  document.addEventListener('webkitfullscreenchange', syncMobileFullscreenButton);
  syncMobileFullscreenButton();
}

/* =========================================================
   ФОНОВОЕ РАДИО ГАЛЕРЕИ
   Запускается только после явного нажатия «Войти» (ограничение autoplay).
   При приближении к кинозалу плавно затихает, внутри кинозала — без звука.
   ========================================================= */
const GALLERY_RADIO_URL = 'https://livestreaming-node-1.srg-ssr.ch/srgssr/rsj/aac/96';
const galleryRadio = new Audio();
galleryRadio.src = GALLERY_RADIO_URL;
galleryRadio.preload = 'none';
galleryRadio.loop = false; // URL является непрерывным live-stream.
galleryRadio.volume = 0.34;
galleryRadio.setAttribute('playsinline', '');
let galleryRadioStarted = false;
let galleryRadioCurrentVolume = 0.34;
const RADIO_MAX_VOLUME = 0.34;
const RADIO_FADE_DISTANCE = 18;

function startGalleryRadio() {
  if (galleryRadioStarted) return;
  galleryRadioStarted = true;
  galleryRadio.volume = RADIO_MAX_VOLUME;
  const playAttempt = galleryRadio.play();
  if (playAttempt && typeof playAttempt.catch === 'function') {
    playAttempt.catch(error => {
      // Некоторые браузеры блокируют сетевой поток или требуют повторного жеста.
      galleryRadioStarted = false;
      console.warn('Не удалось запустить фоновое радио:', error);
    });
  }
}

function updateGalleryRadio(dt) {
  if (!galleryRadioStarted || nightmareModeActive) return;

  const x = camera.position.x;
  const z = camera.position.z;
  const insideCinema = x >= CINEMA_X_MIN && x <= CINEMA_X_MAX &&
                       z >= -CINEMA_HALF_D && z <= CINEMA_HALF_D;

  if (insideCinema) {
    // В кинозале радио полностью беззвучно.
    galleryRadioCurrentVolume = 0;
    galleryRadio.volume = 0;
    return;
  }

  // Евклидово расстояние от игрока до прямоугольника кинозала.
  const dx = Math.max(CINEMA_X_MIN - x, 0, x - CINEMA_X_MAX);
  const dz = Math.max(-CINEMA_HALF_D - z, 0, z - CINEMA_HALF_D);
  const distance = Math.hypot(dx, dz);
  const linear = Math.max(0, Math.min(1, distance / RADIO_FADE_DISTANCE));
  const eased = linear * linear * (3 - 2 * linear);
  const targetVolume = RADIO_MAX_VOLUME * eased;

  // Мягкое изменение громкости при ходьбе, но ровно ноль у входа.
  if (distance <= 0.05) {
    galleryRadioCurrentVolume = 0;
  } else {
    const blend = Math.min(1, Math.max(0, dt) * 3.8);
    galleryRadioCurrentVolume += (targetVolume - galleryRadioCurrentVolume) * blend;
  }
  galleryRadio.volume = Math.max(0, Math.min(RADIO_MAX_VOLUME, galleryRadioCurrentVolume));
}

/* =========================================================
   СЦЕНА
   ========================================================= */
const scene = new THREE.Scene();
// Тёплый почти белый фон сохраняет ощущение светлой музейной галереи.
scene.background = new THREE.Color(0xf8f7f4);
scene.fog = new THREE.Fog(0xf8f7f4, 40, 100);

const camera = new THREE.PerspectiveCamera(70, innerWidth/innerHeight, 0.1, 200);
camera.position.set(0, 1.7, 4);
scene.add(camera); // Нужна в сцене, чтобы видимая плёнка в руках следовала за камерой.

const renderer = new THREE.WebGLRenderer({
  // MSAA removes jagged edges without forcing the canvas down to 1× resolution.
  antialias: true,
  powerPreference: 'high-performance'
});
// Keep mobile rendering sharp while avoiding the full native 3×/4× Retina cost.
let currentRenderPixelRatio = Math.min(devicePixelRatio || 1, MAX_RENDER_PIXEL_RATIO);
renderer.setPixelRatio(currentRenderPixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !isLowPowerDevice;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.getElementById('game').appendChild(renderer.domElement);

function setRenderPixelRatio(nextRatio) {
  const minimum = isMobile ? MIN_MOBILE_PIXEL_RATIO : MAX_RENDER_PIXEL_RATIO;
  const next = THREE.MathUtils.clamp(nextRatio, minimum, MAX_RENDER_PIXEL_RATIO);
  if (Math.abs(next - currentRenderPixelRatio) < 0.035) return;
  currentRenderPixelRatio = next;
  renderer.setPixelRatio(currentRenderPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

// On phones, adapt only the internal render resolution under sustained GPU load.
// Shadows and material quality stay enabled, so the scene does not suddenly look flat.
let renderQualityElapsed = 0;
let renderQualityFrameCount = 0;
let renderQualityDeltaSum = 0;
function updateMobileRenderQuality(dt) {
  if (!isMobile || document.hidden) return;
  renderQualityElapsed += dt;
  renderQualityFrameCount++;
  renderQualityDeltaSum += dt;
  if (renderQualityElapsed < 3) return;

  const averageFrameTime = renderQualityDeltaSum / Math.max(1, renderQualityFrameCount);
  if (averageFrameTime > 1 / 42 && currentRenderPixelRatio > MIN_MOBILE_PIXEL_RATIO) {
    setRenderPixelRatio(currentRenderPixelRatio - 0.1);
  } else if (averageFrameTime < 1 / 56 && currentRenderPixelRatio < Math.min(devicePixelRatio || 1, MAX_RENDER_PIXEL_RATIO)) {
    setRenderPixelRatio(currentRenderPixelRatio + 0.05);
  }

  renderQualityElapsed = 0;
  renderQualityFrameCount = 0;
  renderQualityDeltaSum = 0;
}

const ambient = new THREE.AmbientLight(0xffffff, 0.52);
scene.add(ambient);

const hemi = new THREE.HemisphereLight(0xffffff, 0xe5dfd4, 0.72);
scene.add(hemi);

const dirLight = new THREE.DirectionalLight(0xfff8ed, 0.58);
dirLight.position.set(10, 20, 5);
dirLight.castShadow = !isLowPowerDevice;
if (!isLowPowerDevice) {
  // Mobile keeps real-time shadows at a smaller map size; desktop keeps the sharper map.
  const shadowResolution = isMobile ? 512 : 768;
  dirLight.shadow.mapSize.set(shadowResolution, shadowResolution);
  dirLight.shadow.camera.left = -50;
  dirLight.shadow.camera.right = 50;
  dirLight.shadow.camera.top = 50;
  dirLight.shadow.camera.bottom = -50;
  dirLight.shadow.bias = -0.002;
  dirLight.shadow.normalBias = 0.02;
}
scene.add(dirLight);

/* =========================================================
   МАТЕРИАЛЫ
   ========================================================= */
const floorMat = new THREE.MeshStandardMaterial({ color: 0xece9e2, roughness: 0.88, metalness: 0.02 });
const wallMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
const ceilMat  = new THREE.MeshStandardMaterial({ color: 0xfaf9f6, roughness: 0.96 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x252321, roughness: 0.48, metalness: 0.12 });
const outerFrameMat = new THREE.MeshStandardMaterial({ color: 0x9a805c, roughness: 0.5, metalness: 0.28 });
const columnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
const benchMat  = new THREE.MeshStandardMaterial({ color: 0x6a5140, roughness: 0.72 });
const benchLegMat = new THREE.MeshStandardMaterial({ color: 0x343331, roughness: 0.62 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xd5d0c7, roughness: 0.82 });

// Приглушённые, но различимые акценты: один цвет соответствует одному залу.
const HALL_PALETTE = [
  0x557b91, 0xb66e57, 0x77956b, 0xb7924e,
  0x88739d, 0x4f8985, 0xb7788e, 0x6d82ad,
  0x9a7958, 0x648b9c, 0xa56f4c, 0x87945f,
  0x9b6b80, 0x6f8290, 0xb08a62, 0x748c7b
];
const HALL_PALETTE_CSS = HALL_PALETTE.map(c => `#${c.toString(16).padStart(6, '0')}`);

/* =========================================================
   КОЛЛИДЕРЫ И ДАННЫЕ ДЛЯ МИНИ-КАРТЫ
   ========================================================= */
const colliders = [];
const staticColliderGrid = new Map();
const STATIC_COLLISION_CELL_SIZE = 8;
const mapWalls = [];
const mapColumns = [];
const mapBenches = [];
const mapHalls = [];

function indexStaticCollider(collider) {
  const keys = [];
  const minCellX = Math.floor(collider.minX / STATIC_COLLISION_CELL_SIZE);
  const maxCellX = Math.floor(collider.maxX / STATIC_COLLISION_CELL_SIZE);
  const minCellZ = Math.floor(collider.minZ / STATIC_COLLISION_CELL_SIZE);
  const maxCellZ = Math.floor(collider.maxZ / STATIC_COLLISION_CELL_SIZE);
  for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      const key = `${cellX},${cellZ}`;
      let bucket = staticColliderGrid.get(key);
      if (!bucket) staticColliderGrid.set(key, bucket = []);
      bucket.push(collider);
      keys.push(key);
    }
  }
  collider.staticGridKeys = keys;
}

function unindexStaticCollider(collider) {
  for (const key of collider.staticGridKeys || []) {
    const bucket = staticColliderGrid.get(key);
    if (!bucket) continue;
    const index = bucket.indexOf(collider);
    if (index >= 0) bucket.splice(index, 1);
    if (!bucket.length) staticColliderGrid.delete(key);
  }
  collider.staticGridKeys = [];
}

function addCollider(x, z, w, d, h, yBase = 0) {
  const collider = {
    minX: x - w/2, maxX: x + w/2,
    minZ: z - d/2, maxZ: z + d/2,
    minY: yBase, maxY: yBase + h
  };
  colliders.push(collider);
  indexStaticCollider(collider);
  return collider;
}

function addMapWall(x, z, w, d) {
  mapWalls.push({x, z, w, d});
}

/* =========================================================
   АРХИТЕКТУРА — ДИНАМИЧЕСКИЕ РАЗМЕРЫ КОМНАТ
   
   Размер комнаты зависит от количества картин:
   - 1-3 картины: 6×6м
   - 4-6 картин: 8×8м
   - 7-10 картин: 10×10м
   - 11-15 картин: 12×12м
   - 16+ картин: 14×14м
   
   Картины распределяются по периметру с минимальным зазором 1.8м.
   ========================================================= */
const ROOM_H = 5;
const WALL_T = 0.3;
const HALL_SIZE = 10;
const HALL_HALF = HALL_SIZE / 2;
const DOOR_W = 3;
const DOOR_HALF = DOOR_W / 2;

// Размеры больше не ограничены фиксированным максимумом.
// На каждой стене есть два участка по сторонам от двери: всего 8 участков.
const PAINTING_SPACING = 1.8;
const CORNER_MARGIN = 0.8;
const DOOR_CLEARANCE = DOOR_HALF + 0.35;

function getRoomSize(numPaintings) {
  const slotsPerSegment = Math.max(1, Math.ceil(numPaintings / 8));
  const halfSize = CORNER_MARGIN + DOOR_CLEARANCE + slotsPerSegment * PAINTING_SPACING;
  return Math.ceil(halfSize * 2);
}

const hallData = [];
const compareArtistNames = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
const artists = Object.keys(GALLERY).sort(compareArtistNames);
const roomSizes = artists.map(artist => getRoomSize(GALLERY[artist].length));
const initialMaxRoomSize = roomSizes.length ? Math.max(HALL_SIZE, ...roomSizes) : HALL_SIZE;
// Запас для расширения используется внутри существующих промежутков между залами.
// Он не увеличивает начальный шаг сетки и потому не разрежает всю галерею.
const ROOM_GROWTH_HEADROOM = 8;
const maxRoomSize = initialMaxRoomSize + ROOM_GROWTH_HEADROOM;
const CELL_SIZE = initialMaxRoomSize + 6;

// Делаем нечётную сетку, чтобы центральная ячейка точно совпадала с главным холлом.
let GRID_COLS = Math.max(3, Math.ceil(Math.sqrt(artists.length + 1)));
if (GRID_COLS % 2 === 0) GRID_COLS++;
let GRID_ROWS = Math.max(3, Math.ceil((artists.length + 1) / GRID_COLS));
if (GRID_ROWS % 2 === 0) GRID_ROWS++;
while (GRID_COLS * GRID_ROWS - 1 < artists.length) GRID_ROWS += 2;

function getArtistGridCell(index) {
  if (!Number.isInteger(index) || index < 0) return null;
  let current = 0;
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (row === Math.floor(GRID_ROWS / 2) && col === Math.floor(GRID_COLS / 2)) continue;
      if (current === index) return { row, col };
      current++;
    }
  }
  return null;
}

let hallIndex = 0;
hallGrid:
for (let row = 0; row < GRID_ROWS; row++) {
  for (let col = 0; col < GRID_COLS; col++) {
    if (row === Math.floor(GRID_ROWS / 2) && col === Math.floor(GRID_COLS / 2)) continue;
    if (hallIndex >= artists.length) break hallGrid;

    const artist = artists[hallIndex];
    const numPaintings = GALLERY[artist].length;
    const roomSize = roomSizes[hallIndex];
    const hx = (col - Math.floor(GRID_COLS / 2)) * CELL_SIZE;
    const hz = (row - Math.floor(GRID_ROWS / 2)) * CELL_SIZE;

    hallData.push({
      artist, hx, hz,
      row, col,
      roomSize,
      roomHalf: roomSize / 2,
      numPaintings,
      accentColor: HALL_PALETTE[hallIndex % HALL_PALETTE.length],
      accentCss: HALL_PALETTE_CSS[hallIndex % HALL_PALETTE_CSS.length]
    });

    hallIndex++;
  }
}

const GALLERY_W = GRID_COLS * CELL_SIZE + 10;
const BUILDING_D = GRID_ROWS * CELL_SIZE + 10;
// Кинозал пристроен к восточному крылу. До трёх уровней стеллажей
// помещаются по высоте; ширина подстраивается под число плёнок.
const CINEMA_COLS = Math.max(4, Math.ceil(MOVIES.length / 3));
const CINEMA_ROWS = Math.max(1, Math.ceil(Math.max(1, MOVIES.length) / CINEMA_COLS));
const CINEMA_W = Math.max(20, 5.4 + CINEMA_COLS * 1.35);
const CINEMA_D = Math.min(22, BUILDING_D - 8);
const CINEMA_HALF_D = CINEMA_D / 2;
const GALLERY_EDGE_X = GALLERY_W / 2;
const CINEMA_X_MIN = GALLERY_EDGE_X;
const CINEMA_X_MAX = CINEMA_X_MIN + CINEMA_W;
const CINEMA_CENTER_X = CINEMA_X_MIN + CINEMA_W / 2;
const BUILDING_W = GALLERY_W + CINEMA_W;
const BUILDING_CENTER_X = CINEMA_W / 2;

// Подстраиваем дальность камеры и туман под реальный размер здания.
const buildingDiagonal = Math.hypot(BUILDING_W, BUILDING_D);
camera.far = Math.max(200, buildingDiagonal * 1.5);
camera.updateProjectionMatrix();
scene.fog.near = Math.max(40, Math.max(BUILDING_W, BUILDING_D) * 0.25);
scene.fog.far = Math.max(100, buildingDiagonal * 0.9);

// === ПОЛ И ПОТОЛОК ===
// Ненавязчивая плиточная фактура помогает считывать масштаб и направление движения.
function makeFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ece9e2';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(125, 116, 102, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 510, 510);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(4, 5); ctx.lineTo(508, 5);
  ctx.moveTo(5, 4); ctx.lineTo(5, 508);
  ctx.stroke();
  // Мелкие минеральные вкрапления вместо заметного шума.
  for (let i = 0; i < 420; i++) {
    const x = (i * 197 + 31) % 512;
    const y = (i * 293 + 67) % 512;
    const r = 0.45 + (i % 3) * 0.25;
    ctx.fillStyle = i % 2 ? 'rgba(130, 120, 105, 0.07)' : 'rgba(255,255,255,0.32)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(BUILDING_W / 4, BUILDING_D / 4);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
floorMat.map = makeFloorTexture();
floorMat.needsUpdate = true;

const floor = new THREE.Mesh(new THREE.BoxGeometry(BUILDING_W, 0.2, BUILDING_D), floorMat);
floor.position.set(BUILDING_CENTER_X, -0.1, 0); floor.receiveShadow = true; scene.add(floor);
const floorSurfaces = [floor];

const ceil = new THREE.Mesh(new THREE.BoxGeometry(BUILDING_W, 0.2, BUILDING_D), ceilMat);
ceil.position.set(BUILDING_CENTER_X, ROOM_H, 0); scene.add(ceil);
const ceilingSurfaces = [ceil];

// === ВНЕШНИЕ СТЕНЫ ===
function makeWall(x, z, w, d, h = ROOM_H) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  wall.position.set(x, h/2, z);
  wall.userData.roomWallSegment = true;
  wall.receiveShadow = true;
  wall.castShadow = true;
  scene.add(wall);

  // Низкий тёпло-серый плинтус визуально отделяет стену от пола, не окрашивая её.
  const baseboard = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.015, 0.16, d + 0.015), trimMat
  );
  baseboard.position.set(x, 0.08, z);
  baseboard.userData.roomWallSegment = true;
  scene.add(baseboard);

  addCollider(x, z, w, d, h);
  addMapWall(x, z, w, d);
  return wall;
}

// Внешняя коробка галереи смещена: справа находится пристройка-кинозал.
makeWall(BUILDING_CENTER_X, -BUILDING_D/2, BUILDING_W, WALL_T);
makeWall(BUILDING_CENTER_X,  BUILDING_D/2, BUILDING_W, WALL_T);
makeWall(-GALLERY_W/2, 0, WALL_T, BUILDING_D);
// Перегородка между галереей и кинозалом с отдельным проходом.
const cinemaDoorHalf = 1.8;
const galleryEdgeSeg = (BUILDING_D - cinemaDoorHalf * 2) / 2;
makeWall(GALLERY_EDGE_X, -BUILDING_D/2 + galleryEdgeSeg/2, WALL_T, galleryEdgeSeg);
makeWall(GALLERY_EDGE_X,  BUILDING_D/2 - galleryEdgeSeg/2, WALL_T, galleryEdgeSeg);

// === ЦЕНТРАЛЬНЫЙ ХОЛЛ ===
const hallX = 0;
const hallZ = 0;

const wallSeg = (HALL_SIZE - DOOR_W) / 2;
makeWall(hallX - HALL_HALF/2 - DOOR_HALF/2, hallZ - HALL_HALF, wallSeg, WALL_T);
makeWall(hallX + HALL_HALF/2 + DOOR_HALF/2, hallZ - HALL_HALF, wallSeg, WALL_T);
makeWall(hallX - HALL_HALF/2 - DOOR_HALF/2, hallZ + HALL_HALF, wallSeg, WALL_T);
makeWall(hallX + HALL_HALF/2 + DOOR_HALF/2, hallZ + HALL_HALF, wallSeg, WALL_T);
makeWall(hallX - HALL_HALF, hallZ - HALL_HALF/2 - DOOR_HALF/2, WALL_T, wallSeg);
makeWall(hallX - HALL_HALF, hallZ + HALL_HALF/2 + DOOR_HALF/2, WALL_T, wallSeg);
makeWall(hallX + HALL_HALF, hallZ - HALL_HALF/2 - DOOR_HALF/2, WALL_T, wallSeg);
makeWall(hallX + HALL_HALF, hallZ + HALL_HALF/2 + DOOR_HALF/2, WALL_T, wallSeg);

// Колонны в холле
[[-2.5,-2.5],[2.5,-2.5],[-2.5,2.5],[2.5,2.5]].forEach(([x,z]) => {
  const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, ROOM_H, 0.5), columnMat);
  col.position.set(x, ROOM_H/2, z);
  col.castShadow = true; scene.add(col);
  addCollider(x, z, 0.5, 0.5, ROOM_H);
  mapColumns.push({x, z});
});

/* =========================================================
   ОСОБЫЙ КИНОЗАЛ — ПРОЕКТОР, ЭКРАН И ПОЛКА С ПЛЁНКАМИ
   ========================================================= */
const cinemaWallMat = new THREE.MeshStandardMaterial({ color: 0x17181d, roughness: 0.96 });
const cinemaFloorMat = new THREE.MeshStandardMaterial({ color: 0x292a30, roughness: 0.98 });
const cinemaCeilingMat = new THREE.MeshBasicMaterial({ color: 0x111217, side: THREE.DoubleSide });
const cinemaTrimMat = new THREE.MeshStandardMaterial({ color: 0x9b8059, roughness: 0.45, metalness: 0.45 });
const reelMat = new THREE.MeshStandardMaterial({ color: 0x34363c, roughness: 0.55, metalness: 0.55 });
const reelHubMat = new THREE.MeshStandardMaterial({ color: 0xb18a54, roughness: 0.42, metalness: 0.65 });
const shelfMat = new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.75 });


function makeCinemaWall(x, z, w, d, h = ROOM_H, includeOnMap = true) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cinemaWallMat);
  wall.position.set(x, h/2, z);
  // В маленькой потайной комнате отключаем приём теней: она остаётся тёмной,
  // но не добавляет лишнюю работу теневой карте.
  wall.receiveShadow = includeOnMap;
  scene.add(wall);
  addCollider(x, z, w, d, h);
  if (includeOnMap) addMapWall(x, z, w, d);
  return wall;
}

// Матовые тёмные боковые стены и задняя стена; потолок и ковровая зона отделяют зал от галереи.
// A hidden passage behind the Catanh reel. The wall is split below after
// locating the reel; its middle panel is deliberately non-solid.
const secretMovieIndex = MOVIES.findIndex(m => /catanh/i.test(String(m.title || m.name || '')));
const secretIndex = secretMovieIndex >= 0 ? secretMovieIndex : Math.floor(Math.max(0, MOVIES.length - 1) / 2);
const secretRow = Math.floor(secretIndex / CINEMA_COLS);
const secretRowCount = Math.max(1, Math.min(CINEMA_COLS, MOVIES.length - secretRow * CINEMA_COLS));
const secretX = CINEMA_CENTER_X - (secretRowCount - 1) * 1.35 / 2 + (secretIndex % CINEMA_COLS) * 1.35;
const secretZ = -CINEMA_HALF_D;
const secretWidth = 2.2;
const leftEdge = CINEMA_X_MIN, rightEdge = CINEMA_X_MAX;
const leftWidth = secretX - secretWidth / 2 - leftEdge;
const rightWidth = rightEdge - secretX - secretWidth / 2;
if (leftWidth > 0) makeCinemaWall(leftEdge + leftWidth / 2, secretZ, leftWidth, WALL_T);
if (rightWidth > 0) makeCinemaWall(rightEdge - rightWidth / 2, secretZ, rightWidth, WALL_T);
// Сплошная декоративная панель маскирует проход; коллайдера у неё нет.
const fakeWall = new THREE.Mesh(new THREE.BoxGeometry(secretWidth, ROOM_H, WALL_T), cinemaWallMat);
fakeWall.position.set(secretX, ROOM_H / 2, secretZ);
fakeWall.castShadow = false;
fakeWall.receiveShadow = false;
scene.add(fakeWall);
// На карте фальш-панель закрывает вход так же, как обычная стена.
addMapWall(secretX, secretZ, secretWidth, WALL_T);

// Чуть более просторная прямоугольная комната за панелью.
const secretDepth = 5.6, secretRoomWidth = 4.6;
const secretRoomZ = secretZ - secretDepth / 2 - WALL_T / 2;
const secretBackZ = secretZ - secretDepth - WALL_T / 2;

// Поднятая плоскость вместо коробки, лежавшей ровно на основном полу.
// MeshBasicMaterial сохраняет стабильный тёмный цвет и не мерцает от света/теней.
const secretFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(secretRoomWidth - 0.04, secretDepth - 0.04),
  new THREE.MeshBasicMaterial({ color: 0x202126, side: THREE.DoubleSide, toneMapped: false })
);
secretFloor.rotation.x = -Math.PI / 2;
secretFloor.position.set(secretX, 0.035, secretRoomZ);
secretFloor.castShadow = false;
secretFloor.receiveShadow = false;
scene.add(secretFloor);
floorSurfaces.push(secretFloor);

const secretRoomWallMat = new THREE.MeshBasicMaterial({ color: 0x111217, side: THREE.DoubleSide, toneMapped: false });
const secretCeiling = new THREE.Mesh(
  new THREE.PlaneGeometry(secretRoomWidth, secretDepth), secretRoomWallMat
);
secretCeiling.rotation.x = Math.PI / 2;
secretCeiling.position.set(secretX, 3.2, secretRoomZ);
scene.add(secretCeiling);
ceilingSurfaces.push(secretCeiling);

// Потайные стены физически закрывают комнату, но не попадают в мини-карту.
makeCinemaWall(secretX, secretBackZ, secretRoomWidth, WALL_T, 3.2, false);
makeCinemaWall(secretX - secretRoomWidth / 2, secretRoomZ, WALL_T, secretDepth, 3.2, false);
makeCinemaWall(secretX + secretRoomWidth / 2, secretRoomZ, WALL_T, secretDepth, 3.2, false);
// Боковые части проёма продолжают стену по обе стороны фальш-панели.
const wing = (secretRoomWidth - secretWidth) / 2;
makeCinemaWall(secretX - secretWidth / 2 - wing / 2, secretZ - WALL_T / 2, wing, WALL_T, 3.2, false);
makeCinemaWall(secretX + secretWidth / 2 + wing / 2, secretZ - WALL_T / 2, wing, WALL_T, 3.2, false);
const secretMetal = new THREE.MeshStandardMaterial({color:0x85898d, metalness:0.55, roughness:0.58});
const secretSeat = new THREE.MeshStandardMaterial({color:0x55595d, roughness:0.9});
const chair = new THREE.Group();
const wheelchairHomePosition = new THREE.Vector3(secretX, 0, secretRoomZ - 0.65);
chair.position.copy(wheelchairHomePosition);
scene.add(chair);
const chairWheels = [];
// Коляска движется автономно, пока на ней сидит игрок, и возвращается домой после выхода.
const wheelchairState = {
  mode: 'parked', // parked → leaving → wandering → returning
  target: null,
  path: [],
  finalTarget: null,
  returnStep: 0,
  // Гоночная настройка: 26–36 м/с (примерно 94–130 км/ч).
  speed: 0,
  targetSpeed: 18,
  acceleration: 34,
  wheelSpin: 0,
  blockedTime: 0,
  replanCooldown: 0,
  recovering: false,
  recoveryDestination: null
};
let isRidingWheelchair = false;
let wheelchairLookOffset = 0;
function chairPart(geo, mat, x, y, z) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  chair.add(mesh);
  return mesh;
}
// Простая, читаемая форма кресла: мягкие сиденье/спинка, подлокотники и два колеса.
chairPart(new THREE.BoxGeometry(0.62,0.13,0.62), secretSeat, 0,0.55,0);
chairPart(new THREE.BoxGeometry(0.62,0.62,0.12), secretSeat, 0,0.9,-0.27);
for (const side of [-1,1]) {
  const wheel = chairPart(new THREE.TorusGeometry(0.34,0.04,8,24), secretMetal, side*0.42,0.37,-0.1);
  wheel.rotation.y = Math.PI/2;
  chairWheels.push(wheel);
  const hub = chairPart(new THREE.CylinderGeometry(0.055,0.055,0.1,12), secretMetal, side*0.42,0.37,-0.1);
  hub.rotation.z = Math.PI/2;
  chairPart(new THREE.BoxGeometry(0.045,0.34,0.045), secretMetal, side*0.32,0.69,0.12);
  chairPart(new THREE.BoxGeometry(0.08,0.055,0.48), secretMetal, side*0.32,0.84,0.02);
  const caster = chairPart(new THREE.TorusGeometry(0.095,0.026,6,16), secretMetal, side*0.25,0.13,0.37);
  caster.rotation.y = Math.PI/2;
}
chairPart(new THREE.BoxGeometry(0.5,0.045,0.22), secretMetal, 0,0.22,0.42);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12,12,10),new THREE.MeshBasicMaterial({color:0xffe3a1, toneMapped:false}));
bulb.position.set(secretX,2.77,secretRoomZ); scene.add(bulb);
const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01,0.01,0.4,6),secretMetal);
cord.position.set(secretX,3.02,secretRoomZ); scene.add(cord);
// Маленький локальный источник без теней, чтобы не нагружать рендер.
const secretLight = new THREE.PointLight(0xffcf82, 1.35, 4.8, 2);
secretLight.position.copy(bulb.position);
secretLight.castShadow = false;
scene.add(secretLight);
const signCanvas = document.createElement('canvas'); signCanvas.width=768; signCanvas.height=192;
const signCtx=signCanvas.getContext('2d'); signCtx.fillStyle='#242323'; signCtx.fillRect(0,0,768,192);
signCtx.strokeStyle='#ad946c'; signCtx.lineWidth=8; signCtx.strokeRect(8,8,752,176);
signCtx.fillStyle='#eee2cc'; signCtx.font='bold 54px monospace'; signCtx.textAlign='center'; signCtx.textBaseline='middle'; signCtx.fillText('Ушла на перекур',384,96);
const secretSign = new THREE.Mesh(new THREE.PlaneGeometry(1.7,0.43),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCanvas),side:THREE.DoubleSide}));
secretSign.position.set(secretX,1.95,secretBackZ+WALL_T/2+0.02); scene.add(secretSign);

/* =========================================================
   EYE BAR — потайной неоновый бар за правой стеной кинозала.
   Справа — если стоять у входа и смотреть на экран. Входа нет:
   весь периметр физически закрыт, попасть внутрь можно только полётом.
   ========================================================= */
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

// Use the exact same cubic eye rig as the pursuer, but with a soft
// pastel shell, colorful bezel and no hostile red aura.
const eyeBarFriendlyPalettes = [
  {
    edge: 0x52dff0, shell: 0xe7f7ff, bezel: 0x43d9ef,
    bezelGlow: 0x115e70, pupil: 0x102d3a
  },
  {
    edge: 0xff8bd5, shell: 0xffeff8, bezel: 0xff80cd,
    bezelGlow: 0x70264f, pupil: 0x35172d
  },
  {
    edge: 0xffd58b, shell: 0xfff5df, bezel: 0xffcc75,
    bezelGlow: 0x73501d, pupil: 0x38270f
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

  // The red glow belongs only to the hostile pursuer, never to bar visitors.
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
function updateEyeBar(dt) {
  const now = eyeBarClock + dt;
  eyeBarClock = now;
  const playerIsInside =
    camera.position.x > EYE_BAR_LEFT_X + 0.2 &&
    camera.position.x < EYE_BAR_RIGHT_X - 0.2 &&
    camera.position.z > EYE_BAR_FRONT_Z + 0.2 &&
    camera.position.z < EYE_BAR_BACK_Z - 0.2 &&
    camera.position.y >= 0 &&
    camera.position.y <= EYE_BAR_HEIGHT + 1.2;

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

function isInsideSecretRoom(x, z) {
  const insideX = x > secretX - secretRoomWidth / 2 + 0.18 && x < secretX + secretRoomWidth / 2 - 0.18;
  const frontZ = secretZ - WALL_T / 2 - 0.08;
  const backZ = secretBackZ + WALL_T / 2 + 0.08;
  return insideX && z < frontZ && z > backZ;
}

// Навигационная сетка покрывает ВСЁ здание: галерею, центральный холл,
// комнаты художников и кинозал. A* ведёт коляску через реальные дверные проёмы.
const WHEELCHAIR_GRID_STEP = 0.5;
const WHEELCHAIR_GRID_BOUNDS = {
  minX: -GALLERY_W / 2 + 0.9,
  maxX: CINEMA_X_MAX - 0.9,
  minZ: Math.min(-BUILDING_D / 2 + 0.9, secretRoomZ - secretDepth / 2 + 0.9),
  maxZ: BUILDING_D / 2 - 0.9
};
const WHEELCHAIR_GRID_COLS = Math.max(2, Math.floor((WHEELCHAIR_GRID_BOUNDS.maxX - WHEELCHAIR_GRID_BOUNDS.minX) / WHEELCHAIR_GRID_STEP) + 1);
const WHEELCHAIR_GRID_ROWS = Math.max(2, Math.floor((WHEELCHAIR_GRID_BOUNDS.maxZ - WHEELCHAIR_GRID_BOUNDS.minZ) / WHEELCHAIR_GRID_STEP) + 1);
const wheelchairWalkabilityCache = new Map();
// Коляска заметно шире аватара: колёса выступают по бокам, а подножка — спереди.
// Аппроксимируем её круглым габаритом ~0.94 м, чтобы при поворотах и на скорости
// колёса/подножка не цепляли углы стен. Круг позволяет кэшировать клетки без учёта yaw.
const WHEELCHAIR_CLEARANCE_RADIUS = 0.78;
const WHEELCHAIR_COLLISION_PROBE_RADIUS = 0.14;
const wheelchairFootprintSamples = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  return [
    Math.cos(angle) * (WHEELCHAIR_CLEARANCE_RADIUS - WHEELCHAIR_COLLISION_PROBE_RADIUS),
    Math.sin(angle) * (WHEELCHAIR_CLEARANCE_RADIUS - WHEELCHAIR_COLLISION_PROBE_RADIUS)
  ];
}).concat([[0, 0]]);

function wheelchairCellWorld(ix, iz) {
  return {
    x: WHEELCHAIR_GRID_BOUNDS.minX + ix * WHEELCHAIR_GRID_STEP,
    z: WHEELCHAIR_GRID_BOUNDS.minZ + iz * WHEELCHAIR_GRID_STEP
  };
}

function wheelchairPositionClear(x, z) {
  // Bounds уже отступают от наружных стен здания примерно на 0.9 м.
  if (x < WHEELCHAIR_GRID_BOUNDS.minX - 0.02 || x > WHEELCHAIR_GRID_BOUNDS.maxX + 0.02 ||
      z < WHEELCHAIR_GRID_BOUNDS.minZ - 0.02 || z > WHEELCHAIR_GRID_BOUNDS.maxZ + 0.02) return false;
  for (const [ox, oz] of wheelchairFootprintSamples) {
    if (checkCollision(x + ox, z + oz, 0.82, WHEELCHAIR_COLLISION_PROBE_RADIUS)) return false;
  }
  return true;
}

function wheelchairCellWalkable(ix, iz) {
  if (ix < 0 || iz < 0 || ix >= WHEELCHAIR_GRID_COLS || iz >= WHEELCHAIR_GRID_ROWS) return false;
  const id = iz * WHEELCHAIR_GRID_COLS + ix;
  if (wheelchairWalkabilityCache.has(id)) return wheelchairWalkabilityCache.get(id);
  const point = wheelchairCellWorld(ix, iz);
  const clear = wheelchairPositionClear(point.x, point.z);
  wheelchairWalkabilityCache.set(id, clear);
  return clear;
}

function findNearestWheelchairCell(x, z, maxRadius = 9) {
  const baseX = THREE.MathUtils.clamp(Math.round((x - WHEELCHAIR_GRID_BOUNDS.minX) / WHEELCHAIR_GRID_STEP), 0, WHEELCHAIR_GRID_COLS - 1);
  const baseZ = THREE.MathUtils.clamp(Math.round((z - WHEELCHAIR_GRID_BOUNDS.minZ) / WHEELCHAIR_GRID_STEP), 0, WHEELCHAIR_GRID_ROWS - 1);
  if (wheelchairCellWalkable(baseX, baseZ)) return { ix: baseX, iz: baseZ };

  for (let radius = 1; radius <= maxRadius; radius++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const ix = baseX + dx, iz = baseZ + dz;
        if (wheelchairCellWalkable(ix, iz)) return { ix, iz };
      }
    }
  }
  return null;
}

function wheelchairLineClear(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / 0.22));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!wheelchairPositionClear(from.x + dx * t, from.z + dz * t)) return false;
  }
  return true;
}

// Сглаживаем клеточный A* маршрут: карт не должен дёргаться между соседними
// клетками, а должен проходить длинные свободные дуги на высокой скорости.
function smoothWheelchairPath(points, startPosition) {
  if (!points || points.length < 2) return points || [];
  const result = [];
  let anchor = new THREE.Vector3(startPosition.x, 0, startPosition.z);
  let cursor = 0;
  while (cursor < points.length) {
    let farthest = cursor;
    for (let candidate = points.length - 1; candidate > cursor; candidate--) {
      if (wheelchairLineClear(anchor, points[candidate])) {
        farthest = candidate;
        break;
      }
    }
    const waypoint = points[farthest];
    result.push(waypoint);
    anchor = waypoint;
    cursor = farthest + 1;
  }
  return result;
}

function findWheelchairPath(startPosition, endPosition) {
  const start = findNearestWheelchairCell(startPosition.x, startPosition.z, 12);
  const goal = findNearestWheelchairCell(endPosition.x, endPosition.z, 12);
  if (!start || !goal) return null;

  const cols = WHEELCHAIR_GRID_COLS;
  const total = cols * WHEELCHAIR_GRID_ROWS;
  const startId = start.iz * cols + start.ix;
  const goalId = goal.iz * cols + goal.ix;
  if (startId === goalId) return [];

  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const heap = [];
  const heuristic = (ix, iz) => {
    const dx = Math.abs(goal.ix - ix), dz = Math.abs(goal.iz - iz);
    const diagonal = Math.min(dx, dz);
    return dx + dz + (Math.SQRT2 - 2) * diagonal;
  };
  const push = node => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= node.f) break;
      heap[i] = heap[p]; i = p;
    }
    heap[i] = node;
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length && last) {
      let i = 0;
      while (true) {
        let child = i * 2 + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1].f < heap[child].f) child++;
        if (heap[child].f >= last.f) break;
        heap[i] = heap[child]; i = child;
      }
      heap[i] = last;
    }
    return first;
  };

  gScore[startId] = 0;
  push({ id: startId, ix: start.ix, iz: start.iz, f: heuristic(start.ix, start.iz), g: 0 });
  const directions = [
    [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
    [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]
  ];
  let found = false;
  let expansions = 0;

  while (heap.length && expansions < Math.min(total, 150000)) {
    const current = pop();
    if (closed[current.id]) continue;
    if (current.id === goalId) { found = true; break; }
    closed[current.id] = 1;
    expansions++;

    for (const [dx, dz, cost] of directions) {
      const nx = current.ix + dx, nz = current.iz + dz;
      if (!wheelchairCellWalkable(nx, nz)) continue;
      // Диагональ не должна срезать угол стены.
      if (dx && dz && (!wheelchairCellWalkable(current.ix + dx, current.iz) || !wheelchairCellWalkable(current.ix, current.iz + dz))) continue;
      const nextId = nz * cols + nx;
      if (closed[nextId]) continue;
      const candidate = current.g + cost;
      if (candidate >= gScore[nextId]) continue;
      gScore[nextId] = candidate;
      cameFrom[nextId] = current.id;
      push({ id: nextId, ix: nx, iz: nz, g: candidate, f: candidate + heuristic(nx, nz) });
    }
  }

  if (!found) return null;
  const reversed = [];
  let cursor = goalId;
  while (cursor !== startId && cursor >= 0 && reversed.length < total) {
    const ix = cursor % cols;
    const iz = Math.floor(cursor / cols);
    const point = wheelchairCellWorld(ix, iz);
    reversed.push(new THREE.Vector3(point.x, 0, point.z));
    cursor = cameFrom[cursor];
  }
  if (cursor !== startId) return null;
  return smoothWheelchairPath(reversed.reverse(), startPosition);
}

function setWheelchairRoute(target) {
  const route = findWheelchairPath(chair.position, target);
  if (!route) return false;
  // A* может вернуть пустой путь, если текущая и целевая позиции попали
  // в одну клетку сетки. Не оставляем AI с пустой целью посреди маршрута.
  if (!route.length && Math.hypot(target.x - chair.position.x, target.z - chair.position.z) > 0.28) {
    const directTarget = new THREE.Vector3(target.x, 0, target.z);
    if (!wheelchairLineClear(chair.position, directTarget)) return false;
    route.push(directTarget);
  }
  wheelchairState.path = route;
  wheelchairState.finalTarget = target.clone();
  wheelchairState.target = wheelchairState.path.shift() || null;
  return true;
}

// Цели распределяем по художественным залам и центральному холлу, а не
// случайно по всему прямоугольнику здания. Кинотеатр остаётся редким маршрутом.
const wheelchairGalleryZones = [
  { x: 0, z: 0, halfX: HALL_HALF - 1.0, halfZ: HALL_HALF - 1.0, weight: 1.15 },
  ...hallData.map(hall => ({
    artist: hall.artist,
    x: hall.hx,
    z: hall.hz,
    halfX: Math.max(1.0, hall.roomHalf - 1.0),
    halfZ: Math.max(1.0, hall.roomHalf - 1.0),
    weight: 1.0
  }))
];

function chooseWheelchairGalleryZone() {
  const totalWeight = wheelchairGalleryZones.reduce((sum, zone) => sum + zone.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const zone of wheelchairGalleryZones) {
    roll -= zone.weight;
    if (roll <= 0) return zone;
  }
  return wheelchairGalleryZones[wheelchairGalleryZones.length - 1];
}

function pickWheelchairWanderTarget() {
  // 96% поездок — по художественным залам/центральному холлу, 4% — в кинозал.
  // Это не даёт коляске постоянно возвращаться в одну и ту же большую комнату.
  for (let attempt = 0; attempt < 110; attempt++) {
    let point;
    const chooseCinema = Math.random() < 0.04;
    if (chooseCinema) {
      point = {
        x: CINEMA_X_MIN + 2.2 + Math.random() * Math.max(0.5, CINEMA_W - 4.4),
        z: -CINEMA_HALF_D + 2.0 + Math.random() * Math.max(0.5, CINEMA_D - 4.0)
      };
    } else {
      const zone = chooseWheelchairGalleryZone();
      // Берём внутреннюю часть зала, чтобы не целиться в стены и картины.
      point = {
        x: zone.x + (Math.random() * 2 - 1) * zone.halfX * 0.78,
        z: zone.z + (Math.random() * 2 - 1) * zone.halfZ * 0.78
      };
    }

    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) continue;
    if (point.x < -GALLERY_W / 2 + 1 || point.x > CINEMA_X_MAX - 1 ||
        point.z < -BUILDING_D / 2 + 1 || point.z > BUILDING_D / 2 - 1) continue;
    if (isInsideSecretRoom(point.x, point.z)) continue;
    if (Math.hypot(point.x - chair.position.x, point.z - chair.position.z) < 5.5) continue;
    if (!wheelchairPositionClear(point.x, point.z)) continue;

    const target = new THREE.Vector3(point.x, 0, point.z);
    const route = findWheelchairPath(chair.position, target);
    if (route && route.length >= 1) {
      wheelchairState.targetSpeed = 26 + Math.random() * 10;
      wheelchairState.path = route;
      wheelchairState.finalTarget = target;
      wheelchairState.target = wheelchairState.path.shift() || null;
      return true;
    }
  }
  return false;
}

function startWheelchairReturn() {
  wheelchairState.mode = 'returning';
  wheelchairState.targetSpeed = 22;
  wheelchairState.path = [];
  wheelchairState.finalTarget = wheelchairHomePosition.clone();
  if (!setWheelchairRoute(wheelchairHomePosition)) {
    // Резервный выход на случай, если карта коллизий ещё не построилась.
    wheelchairState.target = new THREE.Vector3(secretX, 0, secretZ + 1.2);
    wheelchairState.path = [];
  }
}

function moveWheelchairTowardTarget(dt) {
  if (!wheelchairState.target) return { reached: true, distance: 0 };
  const dx = wheelchairState.target.x - chair.position.x;
  const dz = wheelchairState.target.z - chair.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.22) {
    chair.position.x = wheelchairState.target.x;
    chair.position.z = wheelchairState.target.z;
    return { reached: true, distance: 0 };
  }

  // Быстрый руль с ограничением угловой скорости: на прямых разгоняется,
  // на поворотах резко доворачивает, как маленький гоночный карт.
  const desiredYaw = Math.atan2(dx, dz);
  const yawDelta = Math.atan2(Math.sin(desiredYaw - chair.rotation.y), Math.cos(desiredYaw - chair.rotation.y));
  const turnRate = 5.6;
  chair.rotation.y += THREE.MathUtils.clamp(yawDelta, -turnRate * dt, turnRate * dt);

  const speedError = wheelchairState.targetSpeed - wheelchairState.speed;
  const accelStep = wheelchairState.acceleration * dt;
  wheelchairState.speed += THREE.MathUtils.clamp(speedError, -accelStep * 1.35, accelStep);
  const travel = Math.min(distance, wheelchairState.speed * dt);
  if (travel <= 0.0001) return { reached: false, distance, moved: false };

  // Мелкие подшаги не позволяют гоночной скорости проскочить тонкую стену.
  const substeps = Math.max(1, Math.ceil(travel / 0.08));
  const substep = travel / substeps;
  let moved = 0;
  for (let i = 0; i < substeps; i++) {
    const nx = chair.position.x + (dx / distance) * substep;
    const nz = chair.position.z + (dz / distance) * substep;
    if (!wheelchairPositionClear(nx, nz)) {
      return { reached: false, blocked: true, distance, moved: moved > 0 };
    }
    chair.position.x = nx;
    chair.position.z = nz;
    moved += substep;
  }

  for (const wheel of chairWheels) wheel.rotateZ(moved / 0.34);
  return { reached: false, distance: Math.max(0, distance - moved), moved: moved > 0.001 };
}

function advanceWheelchairRoute() {
  if (wheelchairState.path && wheelchairState.path.length) {
    wheelchairState.target = wheelchairState.path.shift();
    return;
  }
  wheelchairState.target = null;
  if (wheelchairState.recovering) {
    wheelchairState.recovering = false;
    const resumeTarget = wheelchairState.recoveryDestination;
    wheelchairState.recoveryDestination = null;
    if (resumeTarget && setWheelchairRoute(resumeTarget)) return;
  }
  if (wheelchairState.mode === 'leaving') {
    wheelchairState.mode = 'wandering';
    pickWheelchairWanderTarget();
  } else if (wheelchairState.mode === 'wandering') {
    if (!pickWheelchairWanderTarget()) wheelchairState.retryAt = performance.now() + 500;
  } else if (wheelchairState.mode === 'returning') {
    wheelchairState.mode = 'parked';
    wheelchairState.finalTarget = null;
    chair.position.copy(wheelchairHomePosition);
    chair.rotation.y = 0;
    wheelchairState.speed = 0;
    wheelchairState.targetSpeed = 0;
    wheelchairState.blockedTime = 0;
    wheelchairState.recovering = false;
    wheelchairState.recoveryDestination = null;
  }
}

function recoverWheelchairNavigation() {
  const originalTarget = wheelchairState.finalTarget && wheelchairState.finalTarget.clone();
  wheelchairState.speed = Math.min(wheelchairState.speed, 5.5);
  wheelchairState.blockedTime = 0;
  wheelchairState.target = null;
  wheelchairState.path = [];

  // Ищем свободный выход вокруг корпуса. Важно, что здесь учитывается весь
  // габарит коляски, а не только точка её центра.
  const directions = 24;
  const escapeDistances = [1.2, 1.9, 2.8, 4.0];
  const startAngle = Math.random() * Math.PI * 2;
  for (const radius of escapeDistances) {
    for (let index = 0; index < directions; index++) {
      const angle = startAngle + (index / directions) * Math.PI * 2;
      const candidate = new THREE.Vector3(
        chair.position.x + Math.cos(angle) * radius,
        0,
        chair.position.z + Math.sin(angle) * radius
      );
      if (!wheelchairPositionClear(candidate.x, candidate.z)) continue;
      if (!wheelchairLineClear(chair.position, candidate)) continue;
      wheelchairState.target = candidate;
      wheelchairState.finalTarget = candidate.clone();
      wheelchairState.recoveryDestination = originalTarget;
      wheelchairState.recovering = true;
      return true;
    }
  }

  // Если свободный прямой выезд отсутствует, проверяем ближайшие навигационные
  // клетки и выбираем доступную точку. Это спасает от вечного упора в угол/дверь.
  const baseX = THREE.MathUtils.clamp(
    Math.round((chair.position.x - WHEELCHAIR_GRID_BOUNDS.minX) / WHEELCHAIR_GRID_STEP),
    0, WHEELCHAIR_GRID_COLS - 1
  );
  const baseZ = THREE.MathUtils.clamp(
    Math.round((chair.position.z - WHEELCHAIR_GRID_BOUNDS.minZ) / WHEELCHAIR_GRID_STEP),
    0, WHEELCHAIR_GRID_ROWS - 1
  );
  for (let radius = 1; radius <= 12; radius++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const point = wheelchairCellWorld(baseX + dx, baseZ + dz);
        if (!wheelchairPositionClear(point.x, point.z)) continue;
        if (Math.hypot(point.x - chair.position.x, point.z - chair.position.z) < 0.85) continue;
        if (!wheelchairLineClear(chair.position, point)) continue;
        wheelchairState.target = new THREE.Vector3(point.x, 0, point.z);
        wheelchairState.finalTarget = wheelchairState.target.clone();
        wheelchairState.recoveryDestination = originalTarget;
        wheelchairState.recovering = true;
        return true;
      }
    }
  }

  // Только после попыток выхода из тупика строим повторный маршрут к прежней цели.
  if (originalTarget) {
    const route = findWheelchairPath(chair.position, originalTarget);
    if (route && route.length) {
      wheelchairState.path = route;
      wheelchairState.finalTarget = originalTarget;
      wheelchairState.target = route.shift();
      wheelchairState.recovering = false;
      wheelchairState.recoveryDestination = null;
      return true;
    }
  }

  // Не оставляем ИИ в вечном ожидании: выбираем другую зону либо повторяем возврат.
  wheelchairState.recovering = false;
  wheelchairState.recoveryDestination = null;
  if (wheelchairState.mode === 'wandering') return pickWheelchairWanderTarget();
  if (wheelchairState.mode === 'returning') return setWheelchairRoute(wheelchairHomePosition);
  return false;
}

function updateWheelchairAI(dt) {
  if (wheelchairState.mode === 'parked' || wheelchairState.mode === 'remote') return;
  if (wheelchairState.mode === 'wandering' && !wheelchairState.target) {
    if (performance.now() >= (wheelchairState.retryAt || 0)) pickWheelchairWanderTarget();
    if (!wheelchairState.target) return;
  }
  if (!wheelchairState.target) {
    advanceWheelchairRoute();
    if (!wheelchairState.target) return;
  }

  const result = moveWheelchairTowardTarget(dt);
  if (result.blocked) {
    wheelchairState.speed = Math.min(wheelchairState.speed, 7.5);
    wheelchairState.blockedTime = (wheelchairState.blockedTime || 0) + dt;
    // Немедленно перестраиваем путь; если место тесное, через короткую паузу
    // включается режим освобождения из тупика.
    if (!wheelchairState.replanCooldown || performance.now() >= wheelchairState.replanCooldown) {
      wheelchairState.replanCooldown = performance.now() + 180;
      const destination = wheelchairState.finalTarget;
      const route = destination ? findWheelchairPath(chair.position, destination) : null;
      if (wheelchairState.blockedTime > 0.55) {
        recoverWheelchairNavigation();
      } else if (route && route.length) {
        wheelchairState.path = route;
        wheelchairState.target = route.shift();
      }
    }
    return;
  }

  if (result.moved) {
    wheelchairState.blockedTime = 0;
    wheelchairState.replanCooldown = 0;
  }
  if (result.reached) {
    wheelchairState.recovering = false;
    advanceWheelchairRoute();
  }
}

function updateWheelchairRiderCamera() {
  if (!isRidingWheelchair) return;
  chair.updateMatrixWorld(true);
  const riderEye = chair.localToWorld(new THREE.Vector3(0, 1.23, 0.08));
  camera.position.copy(riderEye);
  yaw = chair.rotation.y + wheelchairLookOffset;
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

// На остальных клиентах кресло следует за игроком, который его занял.
// Для всех участников это остаётся одной и той же видимой коляской.
function syncRemoteWheelchair() {
  if (isRidingWheelchair) return;
  let remoteRider = null;
  for (const avatar of remotePlayers.values()) {
    if (avatar.targetSitting && avatar.targetBenchIndex === -2) {
      remoteRider = avatar;
      break;
    }
  }

  if (remoteRider) {
    wheelchairState.mode = 'remote';
    chair.position.set(remoteRider.root.position.x, 0, remoteRider.root.position.z);
    const syncedWheelchairYaw = Number.isFinite(remoteRider.targetWheelchairYaw)
      ? remoteRider.targetWheelchairYaw
      : remoteRider.root.rotation.y + Math.PI;
    const yawDelta = Math.atan2(Math.sin(syncedWheelchairYaw - chair.rotation.y), Math.cos(syncedWheelchairYaw - chair.rotation.y));
    chair.rotation.y += yawDelta * 0.45;
  } else if (wheelchairState.mode === 'remote') {
    // Если удалённый игрок встал или отключился, кресло тоже возвращается домой.
    startWheelchairReturn();
  }
}

makeCinemaWall(CINEMA_CENTER_X,  CINEMA_HALF_D, CINEMA_W, WALL_T);
makeCinemaWall(CINEMA_X_MAX, 0, WALL_T, BUILDING_D);
const cinemaCarpet = new THREE.Mesh(new THREE.PlaneGeometry(CINEMA_W, CINEMA_D), cinemaFloorMat);
cinemaCarpet.rotation.x = -Math.PI / 2;
cinemaCarpet.position.set(CINEMA_CENTER_X, 0.014, 0);
scene.add(cinemaCarpet);
floorSurfaces.push(cinemaCarpet);
const cinemaCeiling = new THREE.Mesh(new THREE.PlaneGeometry(CINEMA_W, CINEMA_D), cinemaCeilingMat);
cinemaCeiling.rotation.x = -Math.PI / 2;
cinemaCeiling.position.set(CINEMA_CENTER_X, ROOM_H - 0.105, 0);
scene.add(cinemaCeiling);
ceilingSurfaces.push(cinemaCeiling);
mapHalls.push({ x: CINEMA_CENTER_X, z: 0, w: CINEMA_W, d: CINEMA_D, artist: 'CINEMA', color: '#383943' });

// Табличка над проходом.
const cinemaSignCanvas = document.createElement('canvas');
cinemaSignCanvas.width = 900; cinemaSignCanvas.height = 220;
const cinemaSignCtx = cinemaSignCanvas.getContext('2d');
cinemaSignCtx.fillStyle = '#17181d'; cinemaSignCtx.fillRect(0, 0, 900, 220);
cinemaSignCtx.strokeStyle = '#b18a54'; cinemaSignCtx.lineWidth = 8; cinemaSignCtx.strokeRect(12, 12, 876, 196);
cinemaSignCtx.fillStyle = '#eee5d7'; cinemaSignCtx.font = 'bold 78px Courier New';
cinemaSignCtx.textAlign = 'center'; cinemaSignCtx.textBaseline = 'middle';
cinemaSignCtx.fillText('FILM ROOM', 450, 105);
const cinemaSign = new THREE.Mesh(
  new THREE.PlaneGeometry(3.0, 0.73),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cinemaSignCanvas) })
);
cinemaSign.position.set(GALLERY_EDGE_X + 0.16, 4.05, 0);
cinemaSign.rotation.y = -Math.PI / 2;
scene.add(cinemaSign);

// Экран на дальней стене. Его текстура заменяется видео или кадрами GIF при запуске.
function makeStandbyTexture() {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#08090d'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(177,138,84,.75)'; ctx.lineWidth = 3; ctx.strokeRect(38, 38, 1204, 644);
  ctx.fillStyle = '#c4a16d'; ctx.font = 'bold 54px Courier New'; ctx.textAlign = 'center';
  ctx.fillText('THE PRIVATE CINEMA', 640, 310);
  ctx.fillStyle = '#77716a'; ctx.font = '30px Courier New';
  ctx.fillText('INSERT A FILM REEL AT THE PROJECTOR', 640, 382);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const standbyTexture = makeStandbyTexture();
const screenMaterial = new THREE.MeshBasicMaterial({ map: standbyTexture, side: THREE.DoubleSide, toneMapped: false });
// Максимальный габарит вписан в комнату: верхняя кромка остаётся ниже потолка.
const SCREEN_MAX_WIDTH = 8.15;
const SCREEN_MAX_HEIGHT = 4.02;
const SCREEN_CENTER_Y = 2.62;
const screenFrame = new THREE.Mesh(
  new THREE.BoxGeometry(0.16, SCREEN_MAX_HEIGHT + 0.24, SCREEN_MAX_WIDTH + 0.24),
  new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.45, metalness: 0.45 })
);
screenFrame.position.set(CINEMA_X_MAX - 0.36, SCREEN_CENTER_Y, 0);
scene.add(screenFrame);
const screenAccent = new THREE.Mesh(
  new THREE.BoxGeometry(0.035, SCREEN_MAX_HEIGHT + 0.12, SCREEN_MAX_WIDTH + 0.12), cinemaTrimMat
);
screenAccent.position.set(CINEMA_X_MAX - 0.46, SCREEN_CENTER_Y, 0);
scene.add(screenAccent);
const cinemaScreen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_MAX_WIDTH, SCREEN_MAX_HEIGHT), screenMaterial);
// Экран расположен внутри кинозала; экран и рамка всегда остаются ниже потолка.
cinemaScreen.position.set(CINEMA_X_MAX - 0.50, SCREEN_CENTER_Y, 0);
cinemaScreen.rotation.y = -Math.PI / 2;
scene.add(cinemaScreen);

const screenMeshes = [screenFrame, screenAccent, cinemaScreen];
let screenRevealAnimation = null;
function fitCinemaScreen(mediaWidth, mediaHeight, reveal = false) {
  const ratio = Math.max(0.05, (Number(mediaWidth) || 16) / (Number(mediaHeight) || 9));
  let width = Math.min(SCREEN_MAX_WIDTH, SCREEN_MAX_HEIGHT * ratio);
  let height = width / ratio;
  if (height > SCREEN_MAX_HEIGHT) {
    height = SCREEN_MAX_HEIGHT;
    width = height * ratio;
  }

  screenFrame.geometry.dispose();
  screenFrame.geometry = new THREE.BoxGeometry(0.16, height + 0.24, width + 0.24);
  screenAccent.geometry.dispose();
  screenAccent.geometry = new THREE.BoxGeometry(0.035, height + 0.12, width + 0.12);
  cinemaScreen.geometry.dispose();
  cinemaScreen.geometry = new THREE.PlaneGeometry(width, height);

  screenFrame.position.y = SCREEN_CENTER_Y;
  screenAccent.position.y = SCREEN_CENTER_Y;
  cinemaScreen.position.y = SCREEN_CENTER_Y;

  if (reveal) {
    screenMeshes.forEach(mesh => { mesh.scale.y = 0.025; });
    screenRevealAnimation = { startedAt: performance.now(), duration: 920 };
  } else {
    screenMeshes.forEach(mesh => { mesh.scale.y = 1; });
    screenRevealAnimation = null;
  }
}

function updateScreenReveal() {
  if (!screenRevealAnimation) return;
  const t = Math.min(1, (performance.now() - screenRevealAnimation.startedAt) / screenRevealAnimation.duration);
  // Мягкое раскрытие экрана с небольшим упругим финишем.
  const eased = 1 - Math.pow(1 - t, 3);
  const scaleY = Math.max(0.025, eased + Math.sin(Math.PI * t) * 0.055);
  screenMeshes.forEach(mesh => { mesh.scale.y = scaleY; });
  if (typeof projectorGlow !== 'undefined') projectorGlow.intensity = 0.8 * eased;
  if (t >= 1) {
    screenMeshes.forEach(mesh => { mesh.scale.y = 1; });
    screenRevealAnimation = null;
  }
}

// Проектор на низкой тумбе, направлен на экран вдоль оси +X.
const projectorX = CINEMA_X_MIN + 5.1;
const projectorGroup = new THREE.Group();
projectorGroup.position.set(projectorX, 0, 0);
const projectorBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 1.05), shelfMat);
projectorBase.position.y = 0.62; projectorGroup.add(projectorBase);
const projectorPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.16), reelHubMat);
projectorPedestal.position.set(0, 0.28, 0); projectorGroup.add(projectorPedestal);
const projectorBody = new THREE.Mesh(
  new THREE.BoxGeometry(1.15, 0.56, 0.78),
  new THREE.MeshStandardMaterial({ color: 0x292b31, roughness: 0.42, metalness: 0.58 })
);
projectorBody.position.set(0, 1.12, 0);
projectorBody.userData = { kind: 'projector' };
projectorGroup.add(projectorBody);
const projectorLens = new THREE.Mesh(
  new THREE.CylinderGeometry(0.17, 0.17, 0.3, 28),
  new THREE.MeshStandardMaterial({ color: 0x8eacc0, emissive: 0x253d55, metalness: 0.7, roughness: 0.18 })
);
projectorLens.rotation.z = -Math.PI / 2;
projectorLens.position.set(0.68, 1.12, 0);
projectorGroup.add(projectorLens);
const projectorReelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.07, 32);
[-0.37, 0.37].forEach((z) => {
  const disk = new THREE.Mesh(projectorReelGeo, reelMat);
  disk.rotation.x = Math.PI / 2; disk.position.set(-0.15, 1.48, z);
  projectorGroup.add(disk);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 20), reelHubMat);
  hub.rotation.x = Math.PI / 2; hub.position.set(-0.15, 1.48, z + 0.055);
  projectorGroup.add(hub);
});
scene.add(projectorGroup);

const beamLength = Math.max(5, CINEMA_X_MAX - projectorX - 1.0);
const projectorBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(2.65, 0.13, beamLength, 32, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x9db7d0, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide })
);
projectorBeam.rotation.z = -Math.PI / 2;
projectorBeam.position.set(projectorX + beamLength/2 + 0.55, 1.45, 0);
projectorBeam.visible = false;
scene.add(projectorBeam);
const projectorGlow = new THREE.PointLight(0x9db7d0, 0.0, 14, 2);
projectorGlow.position.set(projectorX + 0.9, 1.25, 0);
scene.add(projectorGlow);

function makeFilmLabel(title) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 112;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#202127'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#c4a16d'; ctx.fillRect(0, 0, 10, c.height);
  ctx.fillStyle = '#eee6d9'; ctx.font = 'bold 34px Courier New';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let label = String(title || 'UNTITLED').toUpperCase();
  if (label.length > 23) label = label.slice(0, 20) + '...';
  ctx.fillText(label, 330, 57);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.DoubleSide })
  );
}

const movieReelMeshes = [];
const movieReelLabels = [];
const movieReelRecords = new Map();
const movieRowCounts = [0, 0, 0];
const movieRowStartX = [CINEMA_CENTER_X, CINEMA_CENTER_X, CINEMA_CENTER_X];
const movieShelfMeshes = [];
const rackWallZ = -CINEMA_HALF_D + 0.32;
const rackPitch = 1.35;

function updateMovieShelf(row, count, firstX, lastX) {
  const shelfY = 0.86 + row * 1.18;
  const width = Math.max(1.25, (count - 1) * rackPitch + 1.25);
  let shelf = movieShelfMeshes[row];
  if (!shelf) {
    shelf = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 0.52), shelfMat);
    movieShelfMeshes[row] = shelf;
    scene.add(shelf);
  } else {
    shelf.geometry.dispose();
    shelf.geometry = new THREE.BoxGeometry(width, 0.09, 0.52);
  }
  shelf.position.set((firstX + lastX) / 2, shelfY, rackWallZ + 0.34);
  shelf.castShadow = true;
}

function createMovieReel(movie, index, dynamic = false) {
  const row = Math.floor(index / CINEMA_COLS);
  const col = index % CINEMA_COLS;
  if (row >= 3) return null;

  let x, rowCount;
  if (dynamic) {
    rowCount = movieRowCounts[row] || 0;
    const firstX = movieRowStartX[row];
    x = firstX + rowCount * rackPitch;
    updateMovieShelf(row, rowCount + 1, firstX, x);
    movieRowCounts[row] = rowCount + 1;
  } else {
    rowCount = movieRowCounts[row] || 1;
    const rowStartX = CINEMA_CENTER_X - ((rowCount - 1) * rackPitch) / 2;
    x = rowStartX + col * rackPitch;
  }

  const y = 1.42 + row * 1.18;
  const z = rackWallZ + 0.66;
  const reelGroup = new THREE.Group();
  reelGroup.position.set(x, y, z);

  const reelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 32), reelMat);
  reelBody.rotation.x = Math.PI / 2;
  reelBody.userData = { kind: 'filmReel', movieData: movie };
  reelGroup.add(reelBody);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.025, 8, 32), reelHubMat);
  ring.position.z = 0.055; reelGroup.add(ring);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 24), reelHubMat);
  hub.rotation.x = Math.PI / 2; hub.position.z = 0.06; reelGroup.add(hub);
  for (let spoke = 0; spoke < 3; spoke++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.035), reelHubMat);
    bar.position.z = 0.062; bar.rotation.z = spoke * Math.PI / 3; reelGroup.add(bar);
  }
  scene.add(reelGroup);
  movieReelMeshes.push(reelBody);

  const clipCount = Array.isArray(movie.items) ? movie.items.length : 1;
  const label = makeFilmLabel(`${movie.title || movie.name || `FILM ${index + 1}`} · ${clipCount} CLIP${clipCount === 1 ? '' : 'S'}`);
  label.position.set(x, y - 0.47, rackWallZ + 0.92);
  scene.add(label);
  movieReelLabels.push(label);
  movieReelRecords.set(getMovieStableKey(movie), { group: reelGroup, body: reelBody, label, row, x });

  if (dynamic) registerInteractable(reelBody, x, z);
  return new THREE.Vector3(x, y, z);
}

// Reserve three shelf levels: new reels can be placed immediately without
// changing the cinema room dimensions while players are inside it.
for (let row = 0; row < 3; row++) {
  movieRowCounts[row] = Math.max(0, Math.min(CINEMA_COLS, MOVIES.length - row * CINEMA_COLS));
  if (row >= CINEMA_ROWS || movieRowCounts[row] === 0) continue;
  const count = Math.max(1, movieRowCounts[row]);
  movieRowStartX[row] = movieRowCounts[row] > 0
    ? CINEMA_CENTER_X - ((movieRowCounts[row] - 1) * rackPitch) / 2
    : CINEMA_CENTER_X;
  updateMovieShelf(row, count, movieRowStartX[row], movieRowStartX[row] + (count - 1) * rackPitch);
}
MOVIES.forEach((movie, index) => createMovieReel(movie, index, false));

const builders = createBuilders(scene, camera);
const knownGalleryFiles = new Map(
  Object.entries(GALLERY).map(([artist, files]) => [artist, new Set(files)])
);
const knownMovieKeys = new Set(MOVIES.map(movie => getMovieStableKey(movie)));
let latestMovieKeys = new Set(knownMovieKeys);
const pendingMovieTasks = new Map();
const pendingPaintingTasks = new Map();
const hallByArtist = new Map();
const pendingHallRemoval = new Set();
let catalogCheckRunning = false;
let catalogNotice = null;
const pendingMovieCounts = [0, 0, 0];

function showCatalogReloadNotice(message) {
  if (catalogNotice) return;
  catalogNotice = document.createElement('button');
  catalogNotice.textContent = message;
  catalogNotice.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10000;padding:12px;background:#24201b;color:white;border:1px solid #c4a16d;border-radius:8px;cursor:pointer';
  catalogNotice.addEventListener('click', () => location.reload());
  document.body.appendChild(catalogNotice);
}

function getQueuedMovieTarget(index) {
  const row = Math.floor(index / CINEMA_COLS);
  if (row >= 3) return null;
  const countBefore = movieRowCounts[row] + pendingMovieCounts[row];
  const firstX = movieRowStartX[row];
  const x = firstX + countBefore * rackPitch;
  return new THREE.Vector3(x, 1.42 + row * 1.18, rackWallZ + 0.66);
}

function removeMovieReelFromWorld(key) {
  const record = movieReelRecords.get(key);
  if (!record) return;
  movieReelRecords.delete(key);
  unregisterInteractable(record.body);
  if (currentHover === record.body) currentHover = null;

  if (heldFilm && getMovieStableKey(heldFilm) === key) {
    // The catalog entry is gone, but the player keeps the reel until the eye catches them.
    startFilmThief('deleted');
  }
  if (moviePlayback && getMovieStableKey(moviePlayback.movie) === key) {
    stopProjection({ fromRemote: !!moviePlayback.isRemote });
  }

  scene.remove(record.group);
  scene.remove(record.label);
  record.group.traverse(object => {
    if (object.geometry) object.geometry.dispose();
  });
  if (record.label.material) {
    if (record.label.material.map) record.label.material.map.dispose();
    record.label.material.dispose();
  }
  const bodyIndex = movieReelMeshes.indexOf(record.body);
  if (bodyIndex >= 0) movieReelMeshes.splice(bodyIndex, 1);
  const labelIndex = movieReelLabels.indexOf(record.label);
  if (labelIndex >= 0) movieReelLabels.splice(labelIndex, 1);

  // Trim the shelf to its remaining reels; remove it entirely when empty.
  const remaining = Array.from(movieReelRecords.values()).filter(item => item.row === record.row);
  const shelf = movieShelfMeshes[record.row];
  if (!remaining.length) {
    if (shelf) {
      scene.remove(shelf);
      shelf.geometry.dispose();
      movieShelfMeshes[record.row] = null;
    }
    movieRowCounts[record.row] = 0;
  } else {
    const xs = remaining.map(item => item.x);
    const firstX = Math.min(...xs), lastX = Math.max(...xs);
    movieRowStartX[record.row] = firstX;
    movieRowCounts[record.row] = Math.round((lastX - firstX) / rackPitch) + 1;
    updateMovieShelf(record.row, movieRowCounts[record.row], firstX, lastX);
  }
}

async function checkCatalogUpdates() {
  if (catalogCheckRunning || !gameStarted) return;
  catalogCheckRunning = true;
  try {
    const [galleryResponse, movieResponse] = await Promise.all([
      fetch('gallery.json', { cache: 'no-store' }),
      fetch('movies.json', { cache: 'no-store' })
    ]);
    if (!galleryResponse.ok || !movieResponse.ok) return;
    const gallery = await galleryResponse.json();
    const movieData = await movieResponse.json();
    const latestMovies = Array.isArray(movieData) ? movieData : (movieData.movies || []);
    const latestMovieKeysNow = new Set(latestMovies.map(getMovieStableKey).filter(Boolean));
    latestMovieKeys = latestMovieKeysNow;

    // Сначала убираем удалённые картины. Глаза прилетают к стене и только
    // после этого снимают картину; незавершённые задания отменяются.
    for (const [artist, known] of Array.from(knownGalleryFiles)) {
      const hasArtistFolder = Array.isArray(gallery?.[artist]) && gallery[artist].length > 0;
      if (!hasArtistFolder) {
        knownGalleryFiles.delete(artist);
        delete GALLERY[artist];
        scheduleArtistHallRemoval(artist);
        continue;
      }
      const latestFiles = new Set(gallery[artist]);
      const hall = hallByArtist.get(artist);
      for (const file of Array.from(known)) {
        if (latestFiles.has(file)) continue;
        known.delete(file);
        const pendingKey = getPaintingStableKey(artist, file);
        const pendingTask = pendingPaintingTasks.get(pendingKey);
        if (pendingTask) {
          pendingPaintingTasks.delete(pendingKey);
          if (pendingTask.builderTask) builders.cancel(pendingTask.builderTask);
        }
        if (hall) {
          const slotIndex = hall.paintings.indexOf(file);
          if (slotIndex >= 0) hall.paintings[slotIndex] = null;
        }
        const record = paintingRecords.get(pendingKey);
        if (record) {
          builders.enqueue(record.group.position.clone(), () => removePaintingFromWorld(artist, file));
        }
      }
    }

    // Удалённые киноплёнки остаются пустыми слотами на полке, чтобы новые
    // плёнки не появлялись поверх старых. Если плёнка ещё строится — отменяем задачу.
    for (let index = 0; index < MOVIES.length; index++) {
      const movie = MOVIES[index];
      if (!movie) continue;
      const key = getMovieStableKey(movie);
      if (!key || latestMovieKeysNow.has(key)) continue;
      if (heldFilm && getMovieStableKey(heldFilm) === key) startFilmThief('deleted');
      knownMovieKeys.delete(key);
      MOVIES[index] = null;
      const pending = pendingMovieTasks.get(key);
      if (pending) {
        pendingMovieTasks.delete(key);
        pendingMovieCounts[pending.row] = Math.max(0, pendingMovieCounts[pending.row] - 1);
      }
      const record = movieReelRecords.get(key);
      if (record) {
        builders.enqueue(record.group.position.clone(), () => removeMovieReelFromWorld(key));
      }
    }

    for (const [artist, filesValue] of Object.entries(gallery || {})) {
      if (pendingHallRemoval.has(artist)) continue;
      const files = Array.isArray(filesValue) ? filesValue : [];
      let known = knownGalleryFiles.get(artist);
      let hall = hallByArtist.get(artist);
      if (!known) {
        GALLERY[artist] = [];
        hall = insertRuntimeArtistHall(artist, files.length);
        if (!hall) {
          delete GALLERY[artist];
          showCatalogReloadNotice('Нет свободного места для нового зала — нажмите, чтобы обновить галерею');
          continue;
        }
        known = new Set();
        knownGalleryFiles.set(artist, known);
      }

      const newFiles = files.filter(file => !known.has(file));
      if (hall && newFiles.length) {
        const requestedCount = hall.paintings.length + newFiles.length;
        if (!expandArtistHall(hall, requestedCount)) continue;
      }

      for (const file of files) {
        if (known.has(file)) continue;
        if (!hall) {
          showCatalogReloadNotice('Новый зал не удалось создать без перестройки галереи');
          continue;
        }
        const currentCount = hall.paintings.length;
        if (currentCount >= hall.paintingLayoutCount) continue;
        const plannedRoomSize = hall.expansionState?.targetRoomSize || hall.roomSize;
        const slots = createPaintingSlots(hall.x, hall.z, plannedRoomSize, hall.paintingLayoutCount);
        const slot = slots[currentCount];
        if (!slot) {
          showCatalogReloadNotice('Нет свободной стены — нажмите, чтобы обновить галерею');
          continue;
        }
        known.add(file);
        hall.paintings.push(file);
        const taskKey = getPaintingStableKey(artist, file);
        const taskToken = { target: new THREE.Vector3(slot.x, 2.2, slot.z) };
        pendingPaintingTasks.set(taskKey, taskToken);
        taskToken.builderTask = builders.enqueue(taskToken.target, () => {
          if (pendingPaintingTasks.get(taskKey) !== taskToken) return;
          pendingPaintingTasks.delete(taskKey);
          if (!knownGalleryFiles.get(artist)?.has(file)) return;
          const currentHall = hallByArtist.get(artist);
          const currentIndex = currentHall ? currentHall.paintings.indexOf(file) : -1;
          const currentSlot = currentIndex >= 0
            ? createPaintingSlots(currentHall.x, currentHall.z, currentHall.roomSize, currentHall.paintingLayoutCount)[currentIndex]
            : null;
          if (currentSlot) loadPaintingIntoSlot(artist, file, currentSlot);
        });
      }
    }

    for (const movie of latestMovies) {
      const key = getMovieStableKey(movie);
      if (!key || knownMovieKeys.has(key)) continue;
      const index = MOVIES.length + pendingMovieCounts.reduce((sum, value) => sum + value, 0);
      const row = Math.floor(index / CINEMA_COLS);
      if (row >= 3) {
        showCatalogReloadNotice('Кинополку нужно расширить — нажмите, чтобы обновить галерею');
        continue;
      }
      const target = getQueuedMovieTarget(index);
      pendingMovieCounts[row]++;
      knownMovieKeys.add(key);
      const taskToken = { row };
      pendingMovieTasks.set(key, taskToken);
      builders.enqueue(target, () => {
        if (pendingMovieTasks.get(key) !== taskToken) return;
        pendingMovieTasks.delete(key);
        pendingMovieCounts[row] = Math.max(0, pendingMovieCounts[row] - 1);
        if (!latestMovieKeys.has(key)) {
          knownMovieKeys.delete(key);
          return;
        }
        const placedIndex = MOVIES.length;
        MOVIES.push(movie);
        createMovieReel(movie, placedIndex, true);
      });
    }
  } catch (error) {
    console.warn('Проверка каталога:', error);
  } finally {
    catalogCheckRunning = false;
  }
}
setInterval(checkCatalogUpdates, 3000);

// Свет входа и локальное слабое освещение кинозала.
const cinemaEntryLight = new THREE.PointLight(0xc69b61, 0.65, 9, 2);
cinemaEntryLight.position.set(CINEMA_X_MIN + 1.7, 3.8, 0); scene.add(cinemaEntryLight);
const cinemaScreenLight = new THREE.PointLight(0x7897ba, 0.22, 8, 2);
cinemaScreenLight.position.set(CINEMA_X_MAX - 1.0, 2.6, 0); scene.add(cinemaScreenLight);

/* =========================================================
   ЗАЛЫ ХУДОЖНИКОВ — ДИНАМИЧЕСКИЕ РАЗМЕРЫ
   ========================================================= */
const artistHalls = [];
const benchPositions = [];

function collectHallWorldRefs(sceneChildStart, colliderStart, mapWallStart, mapHallStart, benchStart, mapBenchStart) {
  const roomGroup = new THREE.Group();
  const objects = scene.children.slice(sceneChildStart);
  for (const object of objects) {
    scene.remove(object);
    roomGroup.add(object);
  }
  scene.add(roomGroup);
  return {
    roomGroup,
    colliders: colliders.slice(colliderStart),
    mapWalls: mapWalls.slice(mapWallStart),
    mapHalls: mapHalls.slice(mapHallStart),
    benchPosition: benchPositions[benchStart] || null,
    mapBench: mapBenches[mapBenchStart] || null
  };
}

function moveArtistHallToCell(hall, cell) {
  if (!hall || !cell || !hall.roomGroup) return;
  const hx = (cell.col - Math.floor(GRID_COLS / 2)) * CELL_SIZE;
  const hz = (cell.row - Math.floor(GRID_ROWS / 2)) * CELL_SIZE;
  const oldX = hall.x;
  const oldZ = hall.z;
  const dx = hx - oldX;
  const dz = hz - oldZ;
  if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001) return;

  const roomHalf = hall.roomHalf;
  const pointIsInside = (point, padding = 0) => point &&
    Math.abs(point.x - oldX) <= roomHalf + padding &&
    Math.abs(point.z - oldZ) <= roomHalf + padding;
  const movePoint = point => {
    if (pointIsInside(point, 1.5)) {
      point.x += dx;
      point.z += dz;
    }
  };

  // Переносим игрока и маршрут коляски вместе с комнатой.
  if (pointIsInside(camera.position)) {
    camera.position.x += dx;
    camera.position.z += dz;
    if (sittingAnchor) {
      sittingAnchor.x += dx;
      sittingAnchor.z += dz;
    }
  }
  if (pointIsInside(chair.position)) {
    chair.position.x += dx;
    chair.position.z += dz;
  }
  movePoint(wheelchairState.target);
  movePoint(wheelchairState.finalTarget);
  for (const routePoint of wheelchairState.path) movePoint(routePoint);

  hall.row = cell.row;
  hall.col = cell.col;
  const data = hallData.find(item => item.artist === hall.artist);
  if (data) {
    data.hx = hx;
    data.hz = hz;
    data.row = cell.row;
    data.col = cell.col;
  }

  hall.x = hx;
  hall.z = hz;

  for (const collider of hall.colliders || []) {
    collider.minX += dx; collider.maxX += dx;
    collider.minZ += dz; collider.maxZ += dz;
  }
  for (const wall of hall.mapWalls || []) {
    wall.x += dx; wall.z += dz;
  }
  for (const mapHall of hall.mapHalls || []) {
    mapHall.x += dx; mapHall.z += dz;
  }
  if (hall.benchPosition) {
    hall.benchPosition.x += dx; hall.benchPosition.z += dz;
    hall.benchPosition.sitX += dx; hall.benchPosition.sitZ += dz;
  }
  if (hall.mapBench) {
    hall.mapBench.x += dx; hall.mapBench.z += dz;
  }
  const wheelchairZone = wheelchairGalleryZones.find(zone => zone.artist === hall.artist);
  if (wheelchairZone) {
    wheelchairZone.x = hx;
    wheelchairZone.z = hz;
    wheelchairZone.halfX = Math.max(1.0, hall.roomHalf - 1.0);
    wheelchairZone.halfZ = Math.max(1.0, hall.roomHalf - 1.0);
  }

  const prefix = `${hall.artist}::`;
  for (const [key, record] of paintingRecords) {
    if (!key.startsWith(prefix)) continue;
    if (record.group.parent !== hall.roomGroup) hall.roomGroup.attach(record.group);
    for (const mesh of record.meshes) unregisterInteractable(mesh);
    if (record.collider) {
      removePaintingColliderFromGrid(record.collider);
      record.collider.minX += dx; record.collider.maxX += dx;
      record.collider.minZ += dz; record.collider.maxZ += dz;
      indexPaintingColliderInGrid(record.collider);
    }
  }

  for (const [key, task] of pendingPaintingTasks) {
    if (!key.startsWith(prefix) || !task.target) continue;
    const file = key.slice(prefix.length);
    const slotIndex = hall.paintings.indexOf(file);
    if (slotIndex < 0) continue;
    const slot = createPaintingSlots(hall.x, hall.z, hall.roomSize, hall.paintingLayoutCount)[slotIndex];
    if (slot) task.target.set(slot.x, 2.2, slot.z);
  }

  // Every queued move starts where the previous queued move will finish.
  const buildIsPending = !!hall.buildTask && hall.buildProgress < 1;
  const buildEndPosition = new THREE.Vector3(
    Number(hall.buildBaseX) || 0,
    0,
    Number(hall.buildBaseZ) || 0
  );
  const startPosition = (hall.pendingMovePosition || (buildIsPending ? buildEndPosition : hall.roomGroup.position)).clone();
  const endPosition = startPosition.clone();
  endPosition.x += dx;
  endPosition.z += dz;
  hall.pendingMovePosition = endPosition;
  if (hall.builderTarget) hall.builderTarget.set(hx, 2.0, hz);

  hall.moveTasks ||= new Set();
  let moveFinished = false;
  const moveTask = builders.enqueue(
    new THREE.Vector3(hx, 2.0, hz),
    () => {},
    progress => {
      const eased = progress * progress * (3 - 2 * progress);
      hall.roomGroup.position.lerpVectors(startPosition, endPosition, eased);
      if (progress >= 1 && !moveFinished) {
        moveFinished = true;
        hall.roomGroup.position.copy(endPosition);
        hall.buildBaseX = endPosition.x;
        hall.buildBaseZ = endPosition.z;
        if (hall.pendingMovePosition === endPosition) hall.pendingMovePosition = null;
        hall.moveTasks.delete(moveTask);
        for (const [key, record] of paintingRecords) {
          if (!key.startsWith(prefix)) continue;
          for (const mesh of record.meshes) unregisterInteractable(mesh);
          const worldX = record.group.position.x + endPosition.x;
          const worldZ = record.group.position.z + endPosition.z;
          for (const mesh of record.meshes) registerInteractable(mesh, worldX, worldZ);
        }
      }
    }
  );
  hall.moveTasks.add(moveTask);

  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}
function removeArtistHallFromWorld(artist) {
  const hall = hallByArtist.get(artist);
  const prefix = `${artist}::`;

  if (hall?.buildTask) builders.cancel(hall.buildTask);
  if (hall?.expansionTask) builders.cancel(hall.expansionTask);
  if (hall) {
    hall.expansionTask = null;
    hall.expansionState = null;
  }
  if (hall?.moveTasks) {
    for (const task of Array.from(hall.moveTasks)) builders.cancel(task);
    hall.moveTasks.clear();
  }

  for (const [key, task] of Array.from(pendingPaintingTasks)) {
    if (!key.startsWith(prefix)) continue;
    pendingPaintingTasks.delete(key);
    if (task.builderTask) builders.cancel(task.builderTask);
  }
  for (const [key, record] of Array.from(paintingRecords)) {
    if (record.artist === artist || key.startsWith(prefix)) {
      const file = record.file || key.slice(prefix.length);
      removePaintingFromWorld(artist, file);
    }
  }

  knownGalleryFiles.delete(artist);
  delete GALLERY[artist];
  if (!hall) {
    hallByArtist.delete(artist);
    pendingHallRemoval.delete(artist);
    return;
  }

  const removedIndex = artists.indexOf(artist);
  if (removedIndex >= 0) {
    for (let index = removedIndex + 1; index < artists.length; index++) {
      const nextHall = hallByArtist.get(artists[index]);
      if (nextHall) moveArtistHallToCell(nextHall, getArtistGridCell(index - 1));
    }
    artists.splice(removedIndex, 1);
    roomSizes.splice(removedIndex, 1);
  }

  const insideHall = point => point &&
    Math.abs(point.x - hall.x) <= hall.roomHalf + 1.5 &&
    Math.abs(point.z - hall.z) <= hall.roomHalf + 1.5;
  // Removing a room must not move the local player. The floor is continuous.
  if (insideHall(camera.position)) {
    isSitting = false;
    sittingBench = null;
    sittingAnchor = null;
    sittingSeatIndex = -1;
  }
  if (insideHall(chair.position)) {
    chair.position.copy(wheelchairHomePosition);
    wheelchairState.mode = 'parked';
    wheelchairState.target = null;
    wheelchairState.finalTarget = null;
    wheelchairState.path = [];
  }

  const colliderSet = new Set(hall.colliders || []);
  for (let i = colliders.length - 1; i >= 0; i--) {
    if (colliderSet.has(colliders[i])) {
      unindexStaticCollider(colliders[i]);
      colliders.splice(i, 1);
    }
  }
  const mapWallSet = new Set(hall.mapWalls || []);
  for (let i = mapWalls.length - 1; i >= 0; i--) {
    if (mapWallSet.has(mapWalls[i])) mapWalls.splice(i, 1);
  }
  const mapHallSet = new Set(hall.mapHalls || []);
  for (let i = mapHalls.length - 1; i >= 0; i--) {
    if (mapHallSet.has(mapHalls[i])) mapHalls.splice(i, 1);
  }
  if (hall.benchPosition) {
    const index = benchPositions.indexOf(hall.benchPosition);
    if (index >= 0) benchPositions.splice(index, 1);
  }
  if (hall.mapBench) {
    const index = mapBenches.indexOf(hall.mapBench);
    if (index >= 0) mapBenches.splice(index, 1);
  }

  const zoneIndex = wheelchairGalleryZones.findIndex(zone => zone.artist === artist);
  if (zoneIndex >= 0) wheelchairGalleryZones.splice(zoneIndex, 1);
  const dataIndex = hallData.findIndex(data => data.artist === artist);
  if (dataIndex >= 0) hallData.splice(dataIndex, 1);
  const hallIndex = artistHalls.indexOf(hall);
  if (hallIndex >= 0) artistHalls.splice(hallIndex, 1);
  hallByArtist.delete(artist);

  scene.remove(hall.roomGroup);
  const sharedMaterials = new Set([wallMat, trimMat, benchMat, benchLegMat]);
  hall.roomGroup.traverse(object => {
    if (object.geometry) object.geometry.dispose();
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (sharedMaterials.has(material)) continue;
      if (material.map) material.map.dispose();
      material.dispose();
    }
  });

  pendingHallRemoval.delete(artist);
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}

function scheduleArtistHallRemoval(artist) {
  if (pendingHallRemoval.has(artist)) return;
  pendingHallRemoval.add(artist);
  const hall = hallByArtist.get(artist);
  if (!hall) {
    removeArtistHallFromWorld(artist);
    return;
  }

  if (hall.buildTask) builders.cancel(hall.buildTask);
  if (hall.expansionTask) builders.cancel(hall.expansionTask);
  hall.expansionTask = null;
  hall.expansionState = null;
  if (hall.moveTasks) {
    for (const task of Array.from(hall.moveTasks)) builders.cancel(task);
    hall.moveTasks.clear();
  }
  hall.pendingMovePosition = null;

  // If the room has not started appearing, remove its hidden shell immediately.
  if (!hall.roomGroup.visible && !(hall.buildProgress > 0)) {
    removeArtistHallFromWorld(artist);
    return;
  }

  let startScales = null;
  let removed = false;
  hall.removalTask = builders.enqueue(
    new THREE.Vector3(hall.x, 2.0, hall.z),
    () => { hall.roomGroup.visible = true; },
    progress => {
      hall.roomGroup.visible = true;
      if (!startScales) startScales = hall.wallSections.map(section => section.scale.y);
      const count = hall.wallSections.length;
      hall.wallSections.forEach((section, index) => {
        const dismantled = THREE.MathUtils.clamp(progress * count - index, 0, 1);
        section.scale.y = startScales[index] * (1 - dismantled);
      });
      if (progress >= 1 && !removed) {
        removed = true;
        removeArtistHallFromWorld(artist);
      }
    }
  );
}

function insertRuntimeArtistHall(artist, totalPaintings) {
  if (getRoomSize(totalPaintings) > maxRoomSize) return null;
  const foundIndex = artists.findIndex(current => compareArtistNames(artist, current) < 0);
  const insertIndex = foundIndex < 0 ? artists.length : foundIndex;
  if (!getArtistGridCell(artists.length)) return null;

  // Сдвигаем залы справа налево, чтобы освободить именно алфавитную ячейку.
  for (let index = artists.length - 1; index >= insertIndex; index--) {
    const nextCell = getArtistGridCell(index + 1);
    const existingHall = hallByArtist.get(artists[index]);
    if (!nextCell || !existingHall) return null;
    moveArtistHallToCell(existingHall, nextCell);
  }

  return createRuntimeArtistHall(artist, totalPaintings, getArtistGridCell(insertIndex), insertIndex);
}

function addHallWayfinding(hx, hz, roomHalf, accentColor, onlySide = null) {
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor, roughness: 0.58, metalness: 0.06
  });
  const postH = 3.05;
  const postW = 0.13;
  const postD = 0.18;
  const topY = 3.13;
  const sides = [
    { axis: 'z', sign: -1 }, { axis: 'z', sign: 1 },
    { axis: 'x', sign: -1 }, { axis: 'x', sign: 1 }
  ];

  sides.forEach(({ axis, sign }, sideIndex) => {
    if (onlySide !== null && sideIndex !== onlySide) return;
    const alongX = axis === 'z';
    const wallX = axis === 'x' ? hx + sign * roomHalf : hx;
    const wallZ = axis === 'z' ? hz + sign * roomHalf : hz;

    for (const sideSign of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? postW : postD, postH, alongX ? postD : postW),
        accentMat
      );
      post.position.set(
        wallX + (alongX ? sideSign * (DOOR_HALF - postW / 2 - 0.025) : 0),
        postH / 2,
        wallZ + (!alongX ? sideSign * (DOOR_HALF - postW / 2 - 0.025) : 0)
      );
      post.userData.roomDoorPart = true;
      scene.add(post);
    }

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? DOOR_W - 0.05 : postD, 0.15, alongX ? postD : DOOR_W - 0.05),
      accentMat
    );
    lintel.position.set(wallX, topY, wallZ);
    lintel.userData.roomDoorPart = true;
    scene.add(lintel);

    const threshold = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? DOOR_W - 0.22 : 0.62, 0.025, alongX ? 0.62 : DOOR_W - 0.22),
      accentMat
    );
    threshold.position.set(
      hx + (axis === 'x' ? sign * (roomHalf - 0.36) : 0),
      0.018,
      hz + (axis === 'z' ? sign * (roomHalf - 0.36) : 0)
    );
    threshold.userData.roomDoorPart = true;
    scene.add(threshold);
  });
}

function captureSceneChildrenAsGroup(startIndex, pivot = null) {
  const objects = scene.children.slice(startIndex);
  const group = new THREE.Group();
  scene.add(group);
  if (pivot) group.position.copy(pivot);
  for (const object of objects) {
    group.attach(object);
    if (object.userData.roomDoorPart || object.userData.roomWallSegment) {
      object.userData.basePosition = object.position.clone();
      object.userData.baseScale = object.scale.clone();
    }
  }
  return group;
}

// Four separate construction units: each includes a wall's two segments and its doorway.
function createHallWallSections(hx, hz, roomHalf, accentColor) {
  const seg = (roomHalf * 2 - DOOR_W) / 2;
  const offset = roomHalf - seg / 2;
  const sides = [
    () => {
      makeWall(hx - offset, hz - roomHalf, seg, WALL_T);
      makeWall(hx + offset, hz - roomHalf, seg, WALL_T);
    },
    () => {
      makeWall(hx - offset, hz + roomHalf, seg, WALL_T);
      makeWall(hx + offset, hz + roomHalf, seg, WALL_T);
    },
    () => {
      makeWall(hx - roomHalf, hz - offset, WALL_T, seg);
      makeWall(hx - roomHalf, hz + offset, WALL_T, seg);
    },
    () => {
      makeWall(hx + roomHalf, hz - offset, WALL_T, seg);
      makeWall(hx + roomHalf, hz + offset, WALL_T, seg);
    }
  ];

  return sides.map((createSide, sideIndex) => {
    const startIndex = scene.children.length;
    createSide();
    addHallWayfinding(hx, hz, roomHalf, accentColor, sideIndex);
    const pivot = sideIndex === 0
      ? new THREE.Vector3(hx, 0, hz - roomHalf)
      : sideIndex === 1
        ? new THREE.Vector3(hx, 0, hz + roomHalf)
        : sideIndex === 2
          ? new THREE.Vector3(hx - roomHalf, 0, hz)
          : new THREE.Vector3(hx + roomHalf, 0, hz);
    const section = captureSceneChildrenAsGroup(startIndex, pivot);
    section.userData.roomExpansionAxis = sideIndex < 2 ? 'x' : 'z';
    section.userData.roomNormalAxis = sideIndex < 2 ? 'z' : 'x';
    section.userData.roomNormalSign = sideIndex === 0 || sideIndex === 2 ? -1 : 1;
    return section;
  });
}


function createRuntimeArtistHall(artist, totalPaintings, cell, insertIndex) {
  const sceneChildStart = scene.children.length;
  const colliderStart = colliders.length;
  const mapWallStart = mapWalls.length;
  const mapHallStart = mapHalls.length;
  const benchStart = benchPositions.length;
  const mapBenchStart = mapBenches.length;
  const roomSize = getRoomSize(totalPaintings);
  if (roomSize > maxRoomSize || !cell) return null;

  const hx = (cell.col - Math.floor(GRID_COLS / 2)) * CELL_SIZE;
  const hz = (cell.row - Math.floor(GRID_ROWS / 2)) * CELL_SIZE;
  if (!canPlaceArtistRoomAt(hx, hz, roomSize)) return null;
  const roomHalf = roomSize / 2;
  const colorIndex = insertIndex % HALL_PALETTE.length;
  const accentColor = HALL_PALETTE[colorIndex];
  const accentCss = HALL_PALETTE_CSS[colorIndex];
  const data = {
    artist, hx, hz, row: cell.row, col: cell.col,
    roomSize, roomHalf, numPaintings: totalPaintings, accentColor, accentCss
  };

  const wallSections = createHallWallSections(hx, hz, roomHalf, accentColor);
  wallSections.forEach(section => { section.scale.y = 0; });

  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024; signCanvas.height = 300;
  const ctx = signCanvas.getContext('2d');
  ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, 1024, 300);
  ctx.fillStyle = accentCss; ctx.fillRect(0, 0, 1024, 22);
  ctx.strokeStyle = '#d7d1c7'; ctx.lineWidth = 5; ctx.strokeRect(12, 12, 1000, 276);
  ctx.fillStyle = '#252321'; ctx.font = 'bold 68px Courier New';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const displayArtist = artist.toUpperCase();
  let signFont = 68;
  while (ctx.measureText(displayArtist).width > 900 && signFont > 34) {
    signFont -= 2; ctx.font = `bold ${signFont}px Courier New`;
  }
  ctx.fillText(displayArtist, 512, 150);
  ctx.fillStyle = '#77716a'; ctx.font = '28px Courier New';
  ctx.fillText(`${totalPaintings} WORKS  /  COLLECTION`, 512, 238);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.minFilter = THREE.LinearFilter;
  signTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 0.88),
    new THREE.MeshBasicMaterial({ map: signTexture })
  );
  sign.position.set(hx, 3.85, hz - roomHalf - 1.55);
  scene.add(sign);

  const benchGroup = new THREE.Group();
  benchGroup.position.set(hx, 0, hz);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.7), benchMat);
  seat.position.y = 0.5; seat.castShadow = true; benchGroup.add(seat);
  const legGeo = new THREE.BoxGeometry(0.08, 0.5, 0.08);
  [[-1,-0.28],[1,-0.28],[-1,0.28],[1,0.28]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, benchLegMat);
    leg.position.set(lx, 0.25, lz); leg.castShadow = true; benchGroup.add(leg);
  });
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.08), benchMat);
  back.position.set(0, 0.75, -0.31); back.castShadow = true; benchGroup.add(back);
  scene.add(benchGroup);
  benchPositions.push({ x: hx, z: hz, sitX: hx, sitZ: hz + 0.04 });
  mapBenches.push({ x: hx, z: hz });

  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 1.05),
    new THREE.MeshBasicMaterial({ color: 0xfff8e9 })
  );
  panel.rotation.x = -Math.PI / 2;
  panel.position.set(hx, ROOM_H - 0.12, hz);
  scene.add(panel);
  const light = new THREE.PointLight(0xfff4e3, 1.05, roomSize * 1.65, 1.35);
  light.position.set(hx, ROOM_H - 0.55, hz);
  scene.add(light);

  mapHalls.push({ x: hx, z: hz, w: roomSize, d: roomSize, artist, color: accentCss });
  const refs = collectHallWorldRefs(sceneChildStart, colliderStart, mapWallStart, mapHallStart, benchStart, mapBenchStart);
  refs.roomGroup.position.set(-7, 0, 0);
  refs.roomGroup.visible = false;

  const hall = {
    artist, x: hx, z: hz, row: cell.row, col: cell.col,
    roomSize, roomHalf, paintings: GALLERY[artist],
    paintingLayoutCount: Math.max(1, Math.ceil(totalPaintings / 8)) * 8,
    ...refs,
    wallSections,
    wallBaseRoomSize: roomSize,
    signMesh: sign,
    hallLight: light,
    moveTasks: new Set(),
    buildBaseX: 0, buildBaseZ: 0, buildProgress: 0,
    builderTarget: new THREE.Vector3(hx, 2.0, hz)
  };

  hallData.push(data);
  wheelchairGalleryZones.push({
    artist, x: hx, z: hz,
    halfX: Math.max(1.0, roomHalf - 1.0),
    halfZ: Math.max(1.0, roomHalf - 1.0),
    weight: 1.0
  });
  artists.splice(insertIndex, 0, artist);
  roomSizes.splice(insertIndex, 0, roomSize);
  artistHalls.splice(insertIndex, 0, hall);
  hallByArtist.set(artist, hall);

  hall.buildTask = builders.enqueue(hall.builderTarget, () => {
    refs.roomGroup.visible = true;
    refs.roomGroup.position.set(hall.buildBaseX - 7, 0, hall.buildBaseZ);
  }, progress => {
    hall.buildProgress = progress;
    refs.roomGroup.visible = true;
    refs.roomGroup.position.set(hall.buildBaseX - 7 * (1 - progress), 0, hall.buildBaseZ);
    wallSections.forEach((section, index) => {
      section.scale.y = THREE.MathUtils.clamp(progress * wallSections.length - index, 0, 1);
    });
  });

  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
  return hall;
}
hallData.forEach((data) => {
  const sceneChildStart = scene.children.length;
  const colliderStart = colliders.length;
  const mapWallStart = mapWalls.length;
  const mapHallStart = mapHalls.length;
  const benchStart = benchPositions.length;
  const mapBenchStart = mapBenches.length;
  const { artist, hx, hz, roomSize, roomHalf, accentColor, accentCss } = data;

  const wallSections = createHallWallSections(hx, hz, roomHalf, accentColor);

  // === ТАБЛИЧКА ===
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024; signCanvas.height = 300;
  const sctx = signCanvas.getContext('2d');
  sctx.fillStyle = '#fbfaf7';
  sctx.fillRect(0, 0, 1024, 300);
  sctx.fillStyle = accentCss;
  sctx.fillRect(0, 0, 1024, 22);
  sctx.strokeStyle = '#d7d1c7';
  sctx.lineWidth = 5;
  sctx.strokeRect(12, 12, 1000, 276);
  sctx.fillStyle = '#252321';
  sctx.font = 'bold 68px Courier New';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  const displayArtist = artist.toUpperCase();
  let signFont = 68;
  while (sctx.measureText(displayArtist).width > 900 && signFont > 34) {
    signFont -= 2;
    sctx.font = `bold ${signFont}px Courier New`;
  }
  sctx.fillText(displayArtist, 512, 150);
  sctx.fillStyle = '#77716a';
  sctx.font = '28px Courier New';
  sctx.fillText(`${data.numPaintings} WORKS  /  COLLECTION`, 512, 238);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.minFilter = THREE.LinearFilter;
  signTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.88), signMat);

  signMesh.position.set(hx, 3.85, hz - roomHalf - 1.55);
  signMesh.rotation.y = 0;
  scene.add(signMesh);

  // Лавочка — БЕЗ коллайдера
  const benchGroup = new THREE.Group();
  benchGroup.position.set(hx, 0, hz);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.7), benchMat);
  seat.position.y = 0.5; seat.castShadow = true; benchGroup.add(seat);
  const legGeo = new THREE.BoxGeometry(0.08, 0.5, 0.08);
  [[-1,-0.28],[1,-0.28],[-1,0.28],[1,0.28]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, benchLegMat);
    leg.position.set(lx, 0.25, lz); leg.castShadow = true; benchGroup.add(leg);
  });
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.08), benchMat);
  back.position.set(0, 0.75, -0.31); back.castShadow = true; benchGroup.add(back);
  scene.add(benchGroup);
  
  benchPositions.push({x: hx, z: hz, sitX: hx, sitZ: hz + 0.04});
  mapBenches.push({x: hx, z: hz});

  // Свет
  // Светлая потолочная панель + мягкий тёплый свет без цветного затемнения стен.
  const ceilingPanelMat = new THREE.MeshBasicMaterial({ color: 0xfff8e9 });
  const ceilingPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.05), ceilingPanelMat);
  ceilingPanel.rotation.x = -Math.PI / 2;
  ceilingPanel.position.set(hx, ROOM_H - 0.12, hz);
  scene.add(ceilingPanel);

  const hallLight = new THREE.PointLight(0xfff4e3, 1.05, roomSize * 1.65, 1.35);
  hallLight.position.set(hx, ROOM_H - 0.55, hz);
  scene.add(hallLight);

  mapHalls.push({x: hx, z: hz, w: roomSize, d: roomSize, artist, color: accentCss});
  const refs = collectHallWorldRefs(sceneChildStart, colliderStart, mapWallStart, mapHallStart, benchStart, mapBenchStart);
  artistHalls.push({
    artist, x: hx, z: hz, row: data.row, col: data.col,
    roomSize, roomHalf, paintings: GALLERY[artist],
    paintingLayoutCount: Math.max(1, Math.ceil(GALLERY[artist].length / 8)) * 8,
    ...refs,
    wallSections,
    wallBaseRoomSize: roomSize,
    signMesh,
    hallLight,
    moveTasks: new Set(),
    buildBaseX: 0, buildBaseZ: 0, buildProgress: 1
  });
});
artistHalls.forEach(hall => hallByArtist.set(hall.artist, hall));

/* =========================================================
   РАЗМЕЩЕНИЕ КАРТИН — ПО ПЕРИМЕТРУ С МИН. ЗАЗОРОМ
   ========================================================= */
const textureLoader = new THREE.TextureLoader();
const paintingRecords = new Map();
const interactables = [];
const interactionGrid = new Map();
const INTERACTION_GRID_CELL_SIZE = 8;
const paintingCollisionGrid = new Map();
const COLLISION_GRID_CELL_SIZE = 8;

function spatialKey(x, z, cellSize) {
  return `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
}

function registerInteractable(object, x, z) {
  interactables.push(object);
  const key = spatialKey(x, z, INTERACTION_GRID_CELL_SIZE);
  let bucket = interactionGrid.get(key);
  if (!bucket) interactionGrid.set(key, bucket = []);
  bucket.push(object);
}

function unregisterInteractable(object) {
  const index = interactables.indexOf(object);
  if (index >= 0) interactables.splice(index, 1);
  for (const [key, bucket] of interactionGrid) {
    const itemIndex = bucket.indexOf(object);
    if (itemIndex >= 0) bucket.splice(itemIndex, 1);
    if (!bucket.length) interactionGrid.delete(key);
  }
}

function getNearbyInteractables(x, z) {
  const candidates = [];
  const cx = Math.floor(x / INTERACTION_GRID_CELL_SIZE);
  const cz = Math.floor(z / INTERACTION_GRID_CELL_SIZE);
  // Interaction range is 5 m, so a 3×3 set of 8 m cells covers every candidate.
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const bucket = interactionGrid.get(`${cx + dx},${cz + dz}`);
      if (bucket) candidates.push(...bucket);
    }
  }
  return candidates;
}

function indexPaintingColliderInGrid(collider) {
  const minCellX = Math.floor(collider.minX / COLLISION_GRID_CELL_SIZE);
  const maxCellX = Math.floor(collider.maxX / COLLISION_GRID_CELL_SIZE);
  const minCellZ = Math.floor(collider.minZ / COLLISION_GRID_CELL_SIZE);
  const maxCellZ = Math.floor(collider.maxZ / COLLISION_GRID_CELL_SIZE);
  for (let cz = minCellZ; cz <= maxCellZ; cz++) {
    for (let cx = minCellX; cx <= maxCellX; cx++) {
      const key = `${cx},${cz}`;
      let bucket = paintingCollisionGrid.get(key);
      if (!bucket) paintingCollisionGrid.set(key, bucket = []);
      bucket.push(collider);
    }
  }
}

function removePaintingColliderFromGrid(collider) {
  for (const [key, bucket] of paintingCollisionGrid) {
    const index = bucket.indexOf(collider);
    if (index >= 0) bucket.splice(index, 1);
    if (!bucket.length) paintingCollisionGrid.delete(key);
  }
}

function addPaintingCollider(x, z, width, depth, height, yBase) {
  const collider = {
    minX: x - width / 2, maxX: x + width / 2,
    minZ: z - depth / 2, maxZ: z + depth / 2,
    minY: yBase, maxY: yBase + height
  };
  indexPaintingColliderInGrid(collider);
  // Картины загружаются асинхронно: сбрасываем ранее рассчитанные клетки,
  // чтобы навигация коляски учитывала новые коллидеры после загрузки текстур.
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
  return collider;
}

function makeArtistLabel(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 64px Courier New';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), 512, 64);
  
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.2), mat);
}

function makeOpaqueTexture(image) {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(image, 0, 0);
  
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createPaintingSlots(hx, hz, roomSize, paintingCount) {
  const half = roomSize / 2;
  const slotsPerSegment = Math.max(1, Math.ceil(paintingCount / 8));
  const segments = [
    [-half + CORNER_MARGIN, -DOOR_CLEARANCE],
    [ DOOR_CLEARANCE, half - CORNER_MARGIN]
  ];
  const slots = [];

  // На каждой из четырёх стен по два свободных участка вокруг дверного проёма.
  for (let wallIndex = 0; wallIndex < 4; wallIndex++) {
    for (const [start, end] of segments) {
      const segmentLength = end - start;
      for (let i = 0; i < slotsPerSegment; i++) {
        const along = start + (i + 0.5) * segmentLength / slotsPerSegment;
        let x, z, rotY;

        if (wallIndex === 0) {          // северная стена
          x = hx + along; z = hz - half + 0.15; rotY = 0;
        } else if (wallIndex === 1) {   // восточная стена
          x = hx + half - 0.15; z = hz + along; rotY = -Math.PI / 2;
        } else if (wallIndex === 2) {   // южная стена
          x = hx - along; z = hz + half - 0.15; rotY = Math.PI;
        } else {                        // западная стена
          x = hx - half + 0.15; z = hz - along; rotY = Math.PI / 2;
        }

        slots.push({ x, z, rotY });
      }
    }
  }

  return slots;
}

function refreshArtistHallBoundaries(hall) {
  const oldColliders = new Set(hall.colliders || []);
  for (let index = colliders.length - 1; index >= 0; index--) {
    if (oldColliders.has(colliders[index])) {
      unindexStaticCollider(colliders[index]);
      colliders.splice(index, 1);
    }
  }
  const oldMapWalls = new Set(hall.mapWalls || []);
  for (let index = mapWalls.length - 1; index >= 0; index--) {
    if (oldMapWalls.has(mapWalls[index])) mapWalls.splice(index, 1);
  }

  const half = hall.roomHalf;
  const seg = (hall.roomSize - DOOR_W) / 2;
  const offset = half - seg / 2;
  const walls = [
    { x: hall.x - offset, z: hall.z - half, w: seg, d: WALL_T },
    { x: hall.x + offset, z: hall.z - half, w: seg, d: WALL_T },
    { x: hall.x - offset, z: hall.z + half, w: seg, d: WALL_T },
    { x: hall.x + offset, z: hall.z + half, w: seg, d: WALL_T },
    { x: hall.x - half, z: hall.z - offset, w: WALL_T, d: seg },
    { x: hall.x - half, z: hall.z + offset, w: WALL_T, d: seg },
    { x: hall.x + half, z: hall.z - offset, w: WALL_T, d: seg },
    { x: hall.x + half, z: hall.z + offset, w: WALL_T, d: seg }
  ];
  hall.colliders = walls.map(wall => addCollider(wall.x, wall.z, wall.w, wall.d, ROOM_H));
  hall.mapWalls = walls.map(({x,z,w,d}) => {
    const record = {x,z,w,d};
    mapWalls.push(record);
    return record;
  });
}

function relayoutArtistHallPaintings(hall) {
  const slots = createPaintingSlots(hall.x, hall.z, hall.roomSize, hall.paintingLayoutCount);
  hall.roomGroup.updateMatrixWorld(true);
  for (const record of paintingRecords.values()) {
    if (record.artist !== hall.artist) continue;
    const slotIndex = hall.paintings.indexOf(record.file);
    const slot = slotIndex >= 0 ? slots[slotIndex] : null;
    if (!slot) continue;

    for (const mesh of record.meshes) unregisterInteractable(mesh);
    const localPosition = hall.roomGroup.worldToLocal(new THREE.Vector3(slot.x, 2.2, slot.z));
    record.group.position.copy(localPosition);
    record.group.rotation.y = slot.rotY;

    if (record.collider) {
      removePaintingColliderFromGrid(record.collider);
      const halfW = (record.collider.maxX - record.collider.minX) / 2;
      const halfD = (record.collider.maxZ - record.collider.minZ) / 2;
      record.collider.minX = slot.x - halfW;
      record.collider.maxX = slot.x + halfW;
      record.collider.minZ = slot.z - halfD;
      record.collider.maxZ = slot.z + halfD;
      indexPaintingColliderInGrid(record.collider);
    }
    for (const mesh of record.meshes) registerInteractable(mesh, slot.x, slot.z);
  }
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}

function finishArtistHallExpansion(hall, state) {
  if (hall.expansionState !== state) return;
  const targetSize = state.targetRoomSize;
  hall.roomSize = targetSize;
  hall.roomHalf = targetSize / 2;
  hall.paintingLayoutCount = state.targetLayoutCount;

  const data = hallData.find(item => item.artist === hall.artist);
  if (data) {
    data.roomSize = targetSize;
    data.roomHalf = hall.roomHalf;
    data.numPaintings = state.requestedCount;
  }
  const roomSizeIndex = artists.indexOf(hall.artist);
  if (roomSizeIndex >= 0) roomSizes[roomSizeIndex] = targetSize;
  const mapHall = (hall.mapHalls || []).find(item => item.artist === hall.artist);
  if (mapHall) {
    mapHall.w = targetSize;
    mapHall.d = targetSize;
  }
  if (hall.signMesh) {
    hall.signMesh.position.x = hall.x - hall.roomGroup.position.x;
    hall.signMesh.position.z = hall.z - hall.roomGroup.position.z - hall.roomHalf - 1.55;
  }
  if (hall.hallLight) hall.hallLight.distance = targetSize * 1.65;
  const wheelchairZone = wheelchairGalleryZones.find(zone => zone.artist === hall.artist);
  if (wheelchairZone) {
    wheelchairZone.halfX = Math.max(1.0, hall.roomHalf - 1.0);
    wheelchairZone.halfZ = Math.max(1.0, hall.roomHalf - 1.0);
  }

  refreshArtistHallBoundaries(hall);
  relayoutArtistHallPaintings(hall);
  hall.expansionState = null;
  hall.expansionTask = null;
}

function canPlaceArtistRoomAt(x, z, roomSize, excludedHall = null) {
  const half = roomSize / 2;
  const minimumClearance = 0.5;
  return artistHalls.every(other => {
    if (other === excludedHall) return true;
    const plannedSize = Math.max(other.roomSize || 0, other.expansionState?.targetRoomSize || 0);
    const requiredDistance = half + plannedSize / 2 + minimumClearance;
    // Two square rooms are clear when at least one axis has enough separation.
    return Math.abs(x - other.x) >= requiredDistance ||
           Math.abs(z - other.z) >= requiredDistance;
  });
}

function expandArtistHall(hall, requestedCount) {
  if (!hall) return false;
  const targetRoomSize = getRoomSize(requestedCount);
  const targetLayoutCount = Math.ceil(requestedCount / 8) * 8;
  if (targetRoomSize > maxRoomSize) {
    showCatalogReloadNotice('Для коллекции закончился резерв места вокруг комнаты');
    return false;
  }
  if (hall.expansionState) {
    const nextTargetRoomSize = Math.max(hall.expansionState.targetRoomSize, targetRoomSize);
    if (!canPlaceArtistRoomAt(hall.x, hall.z, nextTargetRoomSize, hall)) {
      showCatalogReloadNotice('Соседний зал уже расширен — для следующего увеличения не хватает прохода');
      return false;
    }
    hall.expansionState.requestedCount = Math.max(hall.expansionState.requestedCount, requestedCount);
    hall.expansionState.targetLayoutCount = Math.max(hall.expansionState.targetLayoutCount, targetLayoutCount);
    hall.expansionState.targetRoomSize = nextTargetRoomSize;
    hall.paintingLayoutCount = hall.expansionState.targetLayoutCount;
    return true;
  }
  if (requestedCount <= hall.paintingLayoutCount) return true;
  if (!canPlaceArtistRoomAt(hall.x, hall.z, targetRoomSize, hall)) {
    showCatalogReloadNotice('Соседний зал уже расширен — для увеличения не хватает прохода');
    return false;
  }

  const baseRoomSize = hall.roomSize;
  const wallBaseRoomSize = hall.wallBaseRoomSize || baseRoomSize;
  const state = {
    baseRoomSize,
    wallBaseRoomSize,
    baseSectionPositions: hall.wallSections.map(section => section.position.clone()),
    baseSignZ: hall.signMesh ? hall.signMesh.position.z : null,
    requestedCount,
    targetLayoutCount,
    targetRoomSize
  };
  hall.expansionState = state;
  hall.paintingLayoutCount = targetLayoutCount;

  let expansionFinished = false;
  hall.expansionTask = builders.enqueue(
    new THREE.Vector3(hall.x, 2.0, hall.z),
    () => {},
    progress => {
      const eased = progress * progress * (3 - 2 * progress);
      const currentTarget = Math.max(state.targetRoomSize, baseRoomSize);
      const geometryFor = size => {
        const segment = Math.max(0.001, (size - DOOR_W) / 2);
        return { segment, offset: size / 2 - segment / 2 };
      };
      const baseGeometry = geometryFor(wallBaseRoomSize);
      const currentGeometry = geometryFor(baseRoomSize);
      const targetGeometry = geometryFor(currentTarget);
      const lengthRatio = THREE.MathUtils.lerp(
        currentGeometry.segment / baseGeometry.segment,
        targetGeometry.segment / baseGeometry.segment,
        eased
      );
      const positionRatio = THREE.MathUtils.lerp(
        currentGeometry.offset / baseGeometry.offset,
        targetGeometry.offset / baseGeometry.offset,
        eased
      );

      if (hall.signMesh && state.baseSignZ !== null) {
        const targetSignZ = hall.z - hall.roomGroup.position.z - currentTarget / 2 - 1.55;
        hall.signMesh.position.z = THREE.MathUtils.lerp(state.baseSignZ, targetSignZ, eased);
      }

      const currentHalf = THREE.MathUtils.lerp(baseRoomSize / 2, currentTarget / 2, eased);
      for (let sectionIndex = 0; sectionIndex < hall.wallSections.length; sectionIndex++) {
        const section = hall.wallSections[sectionIndex];
        const axis = section.userData.roomExpansionAxis || 'x';
        const normalAxis = section.userData.roomNormalAxis || 'z';
        const normalSign = section.userData.roomNormalSign || 1;
        const baseSectionPosition = state.baseSectionPositions[sectionIndex];
        if (baseSectionPosition) {
          section.position[normalAxis] =
            baseSectionPosition[normalAxis] + normalSign * (currentHalf - baseRoomSize / 2);
        }
        section.traverse(object => {
          const basePosition = object.userData.basePosition;
          const baseScale = object.userData.baseScale;
          if (!basePosition || !baseScale) return;
          if (object.userData.roomWallSegment) {
            object.position[axis] = basePosition[axis] * positionRatio;
            object.scale[axis] = baseScale[axis] * lengthRatio;
          } else if (object.userData.roomDoorPart) {
            object.position[axis] = basePosition[axis];
            object.scale[axis] = baseScale[axis];
          }
        });
      }
      if (progress >= 1 && !expansionFinished) {
        expansionFinished = true;
        finishArtistHallExpansion(hall, state);
      }
    }
  );
  return true;
}

function getPaintingStableKey(artist, file) {
  return `${artist}::${file}`;
}

function loadPaintingIntoSlot(artist, file, slot) {
  const paintingData = { artist, file, src: `images/${artist}/${file}` };
  textureLoader.load(
    paintingData.src,
    texture => {
      if (!knownGalleryFiles.get(artist)?.has(file)) {
        texture.dispose();
        return;
      }
      const liveHall = hallByArtist.get(artist);
      const liveIndex = liveHall ? liveHall.paintings.indexOf(file) : -1;
      const liveSlot = liveIndex >= 0
        ? createPaintingSlots(liveHall.x, liveHall.z, liveHall.roomSize, liveHall.paintingLayoutCount)[liveIndex]
        : slot;
      if (!liveSlot) {
        texture.dispose();
        return;
      }
      const opaqueTex = makeOpaqueTexture(texture.image);
      const ratio = opaqueTex.image.width / opaqueTex.image.height;
      const MAX_W = 1.5, MAX_H = 1.2;
      let w, h;
      if (ratio > MAX_W / MAX_H) { w = MAX_W; h = MAX_W / ratio; }
      else { h = MAX_H; w = MAX_H * ratio; }

      const FRAME_PAD = 0.1;
      const FRAME_DEPTH = 0.05;
      const group = new THREE.Group();
      group.position.set(liveSlot.x, 2.2, liveSlot.z);
      group.rotation.y = liveSlot.rotY;

      const outerFrame = new THREE.Mesh(
        new THREE.BoxGeometry(w + FRAME_PAD + 0.12, h + FRAME_PAD + 0.12, FRAME_DEPTH),
        outerFrameMat
      );
      outerFrame.position.z = 0.035;
      outerFrame.castShadow = false;
      group.add(outerFrame);

      const pMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: opaqueTex, toneMapped: false })
      );
      pMesh.position.z = 0.12;
      pMesh.userData = { kind: 'painting', paintingData };
      group.add(pMesh);

      const fMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w + FRAME_PAD, h + FRAME_PAD, FRAME_DEPTH),
        frameMat
      );
      fMesh.position.z = 0.085;
      fMesh.castShadow = false;
      fMesh.userData = { kind: 'painting', paintingData };
      group.add(fMesh);

      const label = makeArtistLabel(artist);
      label.position.set(0, -h / 2 - FRAME_PAD / 2 - 0.25, 0.125);
      group.add(label);

      const parentHall = hallByArtist.get(artist);
      if (parentHall?.roomGroup) {
        const finalRootOffset = parentHall.pendingMovePosition ||
          (parentHall.buildTask && parentHall.buildProgress < 1
            ? new THREE.Vector3(Number(parentHall.buildBaseX) || 0, 0, Number(parentHall.buildBaseZ) || 0)
            : parentHall.roomGroup.position);
        // Keep the painting at its final world slot even if its room is still moving.
        group.position.x -= finalRootOffset.x;
        group.position.z -= finalRootOffset.z;
        parentHall.roomGroup.add(group);
      } else {
        scene.add(group);
      }
      registerInteractable(pMesh, liveSlot.x, liveSlot.z);
      registerInteractable(fMesh, liveSlot.x, liveSlot.z);
      const collider = addPaintingCollider(liveSlot.x, liveSlot.z, 0.3, 0.3, h + FRAME_PAD, 2.2 - (h + FRAME_PAD) / 2);
      paintingRecords.set(getPaintingStableKey(artist, file), {
        artist, file, group, meshes: [pMesh, fMesh], collider, opaqueTex
      });
    },
    undefined,
    error => console.error('Ошибка загрузки:', paintingData.src, error)
  );
}

function removePaintingFromWorld(artist, file) {
  const key = getPaintingStableKey(artist, file);
  const record = paintingRecords.get(key);
  if (!record) return;
  paintingRecords.delete(key);
  for (const mesh of record.meshes) unregisterInteractable(mesh);
  removePaintingColliderFromGrid(record.collider);
  if (currentHover && record.meshes.includes(currentHover)) currentHover = null;
  if (record.group.parent) record.group.parent.remove(record.group);
  else scene.remove(record.group);
  record.group.traverse(object => {
    if (object.geometry) object.geometry.dispose();
    if (object.material && object.material !== outerFrameMat && object.material !== frameMat) {
      if (object.material.map) object.material.map.dispose();
      object.material.dispose();
    }
  });
  if (record.opaqueTex) record.opaqueTex.dispose();
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}

artistHalls.forEach(hall => {
  const slots = createPaintingSlots(hall.x, hall.z, hall.roomSize, hall.paintings.length);
  hall.paintings.forEach((file, index) => {
    const slot = slots[index];
    if (!slot) {
      console.error(`Не найдено место для картины ${hall.artist}/${file}`);
      return;
    }
    loadPaintingIntoSlot(hall.artist, file, slot);
  });
});

/* =========================================================
   МИНИ-КАРТА
   ========================================================= */
const minimapElement = document.getElementById('minimap');
const mapToggle = document.getElementById('mobileMapToggle');
function toggleMinimap() {
  const hidden = minimapElement.classList.toggle('is-hidden');
  mapToggle.textContent = hidden ? 'MAP: OFF' : 'MAP: ON';
  mapToggle.classList.toggle('active', !hidden);
  mapToggle.setAttribute('aria-pressed', String(!hidden));
}
const minimapCanvas = document.getElementById('minimapCanvas');
const drawMinimap = createMinimap({
  canvas: minimapCanvas,
  buildingWidth: BUILDING_W,
  buildingDepth: BUILDING_D,
  buildingCenterX: BUILDING_CENTER_X,
  halls: mapHalls,
  walls: mapWalls,
  columns: mapColumns,
  benches: mapBenches,
  camera,
  getYaw: () => yaw,
  isInsideSecretRoom,
  getRemotePlayers: () => multiplayerSystem.remotePlayers,
  getLocalPlayerColor: () => multiplayerSystem.playerColor,
  getFilmThiefMarkers: () => getFilmThiefMapMarkers()
});

/* =========================================================
   УПРАВЛЕНИЕ — ПК
   ========================================================= */
const keys = {};
let yaw = 0, pitch = 0, locked = false;
let isSitting = false;
let targetY = 1.7;
let sittingBench = null;
let sittingAnchor = null;
let sittingSeatIndex = -1;

let flyMode = false;
const flyIndicator = document.getElementById('flyIndicator');
const FLY_MIN_HEIGHT = 1.7;

function setFlyMode(enabled) {
  const nextMode = enabled === true;
  if (nextMode && isRidingWheelchair) exitWheelchairRide();

  // Clamp only when entering flight from the normal world. Repeated fly(true)
  // must not pull a player back up while they are intentionally underground.
  if (nextMode && !flyMode) {
    camera.position.y = Math.max(FLY_MIN_HEIGHT, camera.position.y);
  }
  flyMode = nextMode;
  flyIndicator.classList.toggle('show', flyMode);

  if (flyMode) {
    isSitting = false;
    sittingBench = null;
    sittingAnchor = null;
    sittingSeatIndex = -1;
    targetY = camera.position.y;
  } else {
    isSitting = false;
    sittingBench = null;
    sittingAnchor = null;
    sittingSeatIndex = -1;
    // Leaving flight underground returns the player to the normal floor level.
    camera.position.y = Math.max(FLY_MIN_HEIGHT, camera.position.y);
    targetY = FLY_MIN_HEIGHT;
    keys['ControlLeft'] = false;
    keys['ControlRight'] = false;
  }

  if (isMobile) document.getElementById('mobileSit').textContent = 'SIT';
  return flyMode;
}

function setFloorVisible(visible) {
  const nextVisible = visible === true;
  // Visibility is changed only on this client; no multiplayer state is published.
  floorSurfaces.forEach(surface => { surface.visible = nextVisible; });
  return nextVisible;
}

function setCeilingVisible(visible) {
  const nextVisible = visible === true;
  // Visibility is changed only on this client; no multiplayer state is published.
  ceilingSurfaces.forEach(surface => { surface.visible = nextVisible; });
  return nextVisible;
}

installCheats({ setFlyMode, setFloorVisible, setCeilingVisible });

addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat && gameStarted &&
      !modal.classList.contains('show') &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) &&
      !document.activeElement?.isContentEditable) {
    e.preventDefault();
    toggleMinimap();
    return;
  }
  keys[e.code] = true;
  if (isProjecting) {
    if (e.code === 'Escape' && !e.repeat) {
      // Во время любого активного просмотра Escape переключает режим мыши:
      // свободный курсор для интерфейса <-> захват мыши для обзора.
      // Сам фильм и удалённая трансляция при этом не затрагиваются.
      e.preventDefault();
      if (locked) {
        if (document.exitPointerLock) document.exitPointerLock();
      } else if (!isMobile && gameStarted && renderer.domElement.requestPointerLock) {
        const request = renderer.domElement.requestPointerLock();
        if (request && typeof request.catch === 'function') {
          request.catch(error => console.info('Не удалось захватить мышь:', error));
        }
      }
      return;
    }
    if (isMovieController()) {
      if (e.code === 'Space' && !e.repeat) { e.preventDefault(); toggleMoviePlayback(); }
      if ((e.code === 'Minus' || e.code === 'NumpadSubtract') && !e.repeat) changeMovieSpeed(-1);
      if ((e.code === 'Equal' || e.code === 'NumpadAdd') && !e.repeat) changeMovieSpeed(1);
      if ((e.code === 'BracketLeft' || e.code === 'ArrowLeft') && !e.repeat) { e.preventDefault(); switchPlaylistItem(-1); }
      if ((e.code === 'BracketRight' || e.code === 'ArrowRight') && !e.repeat) { e.preventDefault(); switchPlaylistItem(1); }
    }
    return;
  }
  if (e.code === 'KeyF' && !flyMode) toggleSit();
  if (e.code === 'KeyE') tryInteract();
  if (e.code === 'KeyQ') dropFilm();
  if (e.code === 'Escape') closeModal();
});
addEventListener('keyup', e => keys[e.code] = false);

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  if (typeof syncMovieLookModeButton === 'function') syncMovieLookModeButton();
});

renderer.domElement.addEventListener('click', () => {
  // Клик по игровому миру захватывает мышь и во время удалённого просмотра.
  // Для возврата к кнопкам используйте Escape.
  if (!isMobile && !locked && gameStarted && renderer.domElement.requestPointerLock) {
    const request = renderer.domElement.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  }
});

document.addEventListener('mousemove', (e) => {
  // Камера вращается только в режиме захвата мыши. При свободном курсоре
  // можно спокойно нажимать элементы HUD, не сдвигая взгляд.
  if (!locked) return;
  if (e.target && e.target.closest && e.target.closest('#movieHud')) return;
  yaw   -= e.movementX * 0.002;
  if (isRidingWheelchair) wheelchairLookOffset = yaw - chair.rotation.y;
  pitch -= e.movementY * 0.002;
  pitch = Math.max(-Math.PI/2 + 0.01, Math.min(Math.PI/2 - 0.01, pitch));
});

/* =========================================================
   УПРАВЛЕНИЕ — МОБИЛКА
   ========================================================= */
const mobile = { moveX: 0, moveY: 0, runToggle: false };

if (isMobile) {
  const joystick = document.getElementById('joystick');
  const knob = document.getElementById('joystickKnob');
  const lookArea = document.getElementById('lookArea');
  const runButton = document.getElementById('mobileRun');
  runButton.addEventListener('click', () => {
    mobile.runToggle = !mobile.runToggle;
    runButton.classList.toggle('active', mobile.runToggle);
    runButton.textContent = mobile.runToggle
      ? 'RUN: ON'
      : (filmThiefState ? 'RUN AWAY' : 'RUN: OFF');
  });

  let joyId = null, joyCenter = {x:0,y:0};
  joystick.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0]; joyId = t.identifier;
    const r = joystick.getBoundingClientRect();
    joyCenter = { x: r.left + r.width/2, y: r.top + r.height/2 };
  }, {passive:false});

  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        let dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
        const max = 55, dist = Math.hypot(dx, dy);
        if (dist > max) { dx = dx/dist*max; dy = dy/dist*max; }
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        mobile.moveX = dx / max; mobile.moveY = dy / max;
      }
    }
  }, {passive:false});

  addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        joyId = null;
        knob.style.transform = 'translate(-50%, -50%)';
        mobile.moveX = 0; mobile.moveY = 0;
      }
    }
  });

  let lookId = null, lastLook = {x:0,y:0};
  lookArea.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0]; lookId = t.identifier;
    lastLook = { x: t.clientX, y: t.clientY };
  }, {passive:false});

  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) {
        yaw   -= (t.clientX - lastLook.x) * 0.005;
        if (isRidingWheelchair) wheelchairLookOffset = yaw - chair.rotation.y;
        pitch -= (t.clientY - lastLook.y) * 0.005;
        pitch = Math.max(-Math.PI/2 + 0.01, Math.min(Math.PI/2 - 0.01, pitch));
        lastLook = { x: t.clientX, y: t.clientY };
      }
    }
  }, {passive:false});

  addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
  });

  document.getElementById('mobileInteract').addEventListener('touchstart', (e) => {
    e.preventDefault(); tryInteract();
  }, {passive:false});

  document.getElementById('mobileSit').addEventListener('touchstart', (e) => {
    e.preventDefault(); if (!flyMode) toggleSit();
  }, {passive:false});

  document.getElementById('mobileMapToggle').addEventListener('click', toggleMinimap);
}

/* =========================================================
   СИДЕНИЕ
   ========================================================= */
const sitHint = document.getElementById('sitHint');
let nearBench = false;
let nearWheelchair = false;
const SIT_DISTANCE = 2.0;

function checkNearBench() {
  const mobileSitButton = document.getElementById('mobileSit');
  if (flyMode) {
    nearBench = false;
    nearWheelchair = false;
    sitHint.classList.remove('show');
    mobileSitButton.classList.remove('active');
    mobileSitButton.textContent = 'SIT';
    return;
  }

  if (isSitting) {
    nearBench = false;
    nearWheelchair = false;
    sitHint.textContent = 'PRESS F / STAND UP';
    sitHint.classList.add('show');
    mobileSitButton.classList.add('active');
    mobileSitButton.textContent = 'STAND';
    return;
  }

  const px = camera.position.x, pz = camera.position.z;
  const wheelchairDistance = Math.hypot(px - chair.position.x, pz - chair.position.z);
  if (wheelchairDistance < SIT_DISTANCE) {
    nearWheelchair = true;
    nearBench = false;
    sittingBench = null;
    const available = wheelchairState.mode === 'parked';
    sitHint.textContent = available ? 'PRESS F TO RIDE THE WHEELCHAIR' : 'WHEELCHAIR IS MOVING';
    sitHint.classList.add('show');
    mobileSitButton.classList.toggle('active', available);
    mobileSitButton.textContent = available ? 'RIDE' : 'WAIT';
    return;
  }
  nearWheelchair = false;

  let closestDist = SIT_DISTANCE;
  let closestBench = null;
  benchPositions.forEach(bench => {
    const dist = Math.hypot(px - bench.x, pz - bench.z);
    if (dist < closestDist) {
      closestDist = dist;
      closestBench = bench;
    }
  });

  nearBench = !!closestBench;
  if (nearBench) {
    sittingBench = closestBench;
    sitHint.textContent = 'PRESS F TO SIT';
    sitHint.classList.add('show');
    mobileSitButton.classList.add('active');
    mobileSitButton.textContent = 'SIT';
  } else {
    sitHint.classList.remove('show');
    mobileSitButton.classList.remove('active');
    mobileSitButton.textContent = 'SIT';
    sittingBench = null;
  }
}

function exitWheelchairRide() {
  if (!isRidingWheelchair) return;
  chair.updateMatrixWorld(true);
  const dismountOffsets = [
    new THREE.Vector3(0.92, 1.7, 0.05),
    new THREE.Vector3(-0.92, 1.7, 0.05),
    new THREE.Vector3(0, 1.7, 1.05)
  ];
  let dismountPosition = null;
  for (const localOffset of dismountOffsets) {
    const candidate = chair.localToWorld(localOffset.clone());
    if (!checkCollision(candidate.x, candidate.z, 1.7)) {
      dismountPosition = candidate;
      break;
    }
  }

  isRidingWheelchair = false;
  isSitting = false;
  sittingAnchor = null;
  sittingBench = null;
  sittingSeatIndex = -1;
  targetY = 1.7;
  if (dismountPosition) camera.position.copy(dismountPosition);
  else camera.position.set(chair.position.x + 0.9, 1.7, chair.position.z + 0.2);
  startWheelchairReturn();

  const mobileSitButton = document.getElementById('mobileSit');
  mobileSitButton.textContent = 'SIT';
  mobileSitButton.classList.remove('active');
  sitHint.textContent = 'THE WHEELCHAIR IS GOING HOME';
  sitHint.classList.add('show');
}

function toggleSit() {
  const mobileSitButton = document.getElementById('mobileSit');
  if (isRidingWheelchair) {
    exitWheelchairRide();
    return;
  }
  if (isSitting) {
    // Встаём перед лавкой, а не продолжаем двигаться в сидячей позе.
    const bench = sittingBench;
    isSitting = false;
    sittingAnchor = null;
    sittingSeatIndex = -1;
    targetY = 1.7;
    if (bench) {
      const standZ = (bench.sitZ ?? (bench.z + 0.04)) + 0.78;
      if (!checkCollision(bench.x, standZ, 1.7)) {
        camera.position.x = bench.x;
        camera.position.z = standZ;
      }
    }
    sittingBench = null;
    mobileSitButton.textContent = 'SIT';
    mobileSitButton.classList.remove('active');
    return;
  }

  if (nearWheelchair && wheelchairState.mode === 'parked' && !flyMode) {
    isRidingWheelchair = true;
    isSitting = true;
    sittingBench = null;
    sittingAnchor = null;
    sittingSeatIndex = 0;
    wheelchairLookOffset = yaw - chair.rotation.y;
    wheelchairState.mode = 'leaving';
    wheelchairState.speed = 0;
    wheelchairState.targetSpeed = 18;
    wheelchairState.path = [];
    const cinemaExit = new THREE.Vector3(secretX, 0, secretZ + 1.25);
    if (!setWheelchairRoute(cinemaExit)) wheelchairState.target = cinemaExit;
    targetY = 1.7;
    mobile.runToggle = false;
    const runButton = document.getElementById('mobileRun');
    if (runButton) {
      runButton.classList.remove('active');
      runButton.textContent = 'RUN: OFF';
    }
    updateWheelchairRiderCamera();
    mobileSitButton.textContent = 'STAND';
    mobileSitButton.classList.add('active');
    sitHint.textContent = 'PRESS F / STAND UP';
    return;
  }

  if (nearBench && sittingBench && !flyMode) {
    const benchIndex = benchPositions.indexOf(sittingBench);
    const occupied = new Set();
    for (const avatar of remotePlayers.values()) {
      if (avatar.targetSitting && avatar.targetBenchIndex === benchIndex && avatar.targetSeatIndex >= 0) occupied.add(avatar.targetSeatIndex);
    }
    const freeSeat = [0, 1].find(index => !occupied.has(index));
    if (freeSeat === undefined) {
      sitHint.textContent = 'BENCH IS FULL';
      sitHint.classList.add('show');
      return;
    }
    isSitting = true;
    sittingSeatIndex = freeSeat;
    // На каждой лавочке два синхронизируемых места рядом.
    const seatOffset = freeSeat === 0 ? -0.52 : 0.52;
    sittingAnchor = new THREE.Vector3((sittingBench.sitX ?? sittingBench.x) + seatOffset, 1.16, sittingBench.sitZ ?? (sittingBench.z + 0.04));
    camera.position.copy(sittingAnchor);
    targetY = sittingAnchor.y;
    mobile.runToggle = false;
    const runButton = document.getElementById('mobileRun');
    if (runButton) {
      runButton.classList.remove('active');
      runButton.textContent = 'RUN: OFF';
    }
    mobileSitButton.textContent = 'STAND';
    mobileSitButton.classList.add('active');
    sitHint.textContent = 'PRESS F / STAND UP';
  }
}

/* =========================================================
   ВЗАИМОДЕЙСТВИЕ — КАРТИНЫ, ПЛЁНКИ И ПРОЕКТОР
   ========================================================= */
const raycaster = new THREE.Raycaster();
const center = new THREE.Vector2(0, 0);
let currentHover = null;
const hint = document.getElementById('hint');
const mobileBtn = document.getElementById('mobileInteract');
const filmStatus = document.getElementById('filmStatus');
const filmStatusText = document.getElementById('filmStatusText');
const movieHud = document.getElementById('movieHud');
const movieHudTitle = document.getElementById('movieHudTitle');
const movieHudState = document.getElementById('movieHudState');
const movieToggleBtn = document.getElementById('movieToggle');
const movieSoundBtn = document.getElementById('movieSound');
const projectionVideoElement = document.getElementById('movieVideoSource');
const movieLookModeButton = document.getElementById('movieLookMode');

function syncMovieLookModeButton() {
  if (!movieLookModeButton) return;
  movieLookModeButton.classList.toggle('active', locked);
  movieLookModeButton.textContent = locked ? 'MOUSE LOCKED · ESC' : 'LOCK MOUSE';
}

if (movieLookModeButton) {
  movieLookModeButton.hidden = isMobile;
  movieLookModeButton.addEventListener('click', () => {
    if (locked) {
      if (document.exitPointerLock) document.exitPointerLock();
      return;
    }
    if (renderer.domElement.requestPointerLock) {
      const request = renderer.domElement.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(error => console.info('Pointer lock недоступен:', error));
    }
  });
  syncMovieLookModeButton();
}

function solveProjectiveTransform(sourceWidth, sourceHeight, quad) {
  const source = [[0, 0], [sourceWidth, 0], [sourceWidth, sourceHeight], [0, sourceHeight]];
  const matrix = [];
  const values = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = source[i];
    const [X, Y] = quad[i];
    matrix.push([x, 0, y, 0, 1, 0, -X * x, -X * y]);
    values.push(X);
    matrix.push([0, x, 0, y, 0, 1, -Y * x, -Y * y]);
    values.push(Y);
  }

  // Gaussian elimination with partial pivoting for the 8 homography parameters.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    }
    if (Math.abs(matrix[pivot][col]) < 1e-10) return null;
    [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
    [values[col], values[pivot]] = [values[pivot], values[col]];
    const divisor = matrix[col][col];
    for (let j = col; j < 8; j++) matrix[col][j] /= divisor;
    values[col] /= divisor;
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = matrix[row][col];
      for (let j = col; j < 8; j++) matrix[row][j] -= factor * matrix[col][j];
      values[row] -= factor * values[col];
    }
  }
  return values;
}

function parkMovieVideoElement() {
  if (!projectionVideoElement) return;
  projectionVideoElement.classList.remove('projected-video');
  projectionVideoElement.style.position = 'fixed';
  projectionVideoElement.style.left = '3px';
  projectionVideoElement.style.top = '3px';
  projectionVideoElement.style.right = 'auto';
  projectionVideoElement.style.bottom = 'auto';
  projectionVideoElement.style.width = isMobile ? '32px' : '2px';
  projectionVideoElement.style.height = isMobile ? '18px' : '2px';
  projectionVideoElement.style.maxWidth = 'none';
  projectionVideoElement.style.maxHeight = 'none';
  projectionVideoElement.style.aspectRatio = 'auto';
  projectionVideoElement.style.opacity = '0.01';
  projectionVideoElement.style.transform = 'none';
  projectionVideoElement.style.webkitTransform = 'none';
  projectionVideoElement.style.transformOrigin = '0 0';
  projectionVideoElement.style.filter = 'none';
  projectionVideoElement.style.border = '0';
  projectionVideoElement.style.borderRadius = '0';
  projectionVideoElement.style.boxShadow = 'none';
  projectionVideoElement.style.zIndex = '5';
  projectionVideoElement.style.visibility = 'visible';
  if (cinemaScreen) cinemaScreen.visible = true;
}

function updateMovieVideoOverlay() {
  // Mobile playback is a WebGL VideoTexture on cinemaScreen, exactly like the PC screen.
  if (projectionVideoElement?.classList.contains('projected-video')) {
    parkMovieVideoElement();
  }
  if (cinemaScreen) cinemaScreen.visible = true;
}

function makeMovieErrorTexture(error) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#08090d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#b18a54';
  ctx.lineWidth = 5;
  ctx.strokeRect(36, 36, 1208, 648);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c9a978';
  ctx.font = 'bold 48px Courier New';
  ctx.fillText('VIDEO COULD NOT PLAY', 640, 250);
  ctx.fillStyle = '#eee7dc';
  ctx.font = '26px Courier New';
  const message = String(error && error.message || error || 'Unknown error');
  const wrapped = message.match(/.{1,76}(?:\s|$)/g) || [message];
  wrapped.slice(0, 6).forEach((line, index) => ctx.fillText(line.trim(), 640, 330 + index * 42));
  ctx.fillStyle = '#a9987f';
  ctx.font = '22px Courier New';
  ctx.fillText('FOR IPHONE / SAFARI: MP4 H.264 + AAC', 640, 610);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

// HUD виден только внутри кинозала. Сам сеанс и видео не останавливаются,
// когда игрок выходит за его границы.
function isLocalPlayerInsideCinema(margin = 0.35) {
  const x = camera.position.x;
  const z = camera.position.z;
  return x >= CINEMA_X_MIN + margin && x <= CINEMA_X_MAX - margin &&
         z >= -CINEMA_HALF_D + margin && z <= CINEMA_HALF_D - margin;
}

function syncCinemaPresence() {
  const inside = isLocalPlayerInsideCinema(0);
  if (heldFilm && !inside && !filmThiefState) startFilmThief('leaving');
  if (inside === cinemaWasInside) return;
  cinemaWasInside = inside;
  if (!inside) {
    if (heldFilm) startFilmThief('leaving');
    if (moviePlayback && moviePlayback.isRemote) stopProjection({ fromRemote: true });
    else if (moviePlayback && moviePlayback.video) {
      cinemaSavedMuted = moviePlayback.video.muted;
      moviePlayback.video.muted = true;
    }
  } else {
    if (moviePlayback && moviePlayback.isController && moviePlayback.video && cinemaSavedMuted !== null) {
      moviePlayback.video.muted = cinemaSavedMuted;
      cinemaSavedMuted = null;
    }
    if (!moviePlayback && latestCinemaRecords.length) handleRemotePlayersSnapshot(latestCinemaRecords);
  }
}

function syncMovieHudVisibility() {
  const active = !!(isProjecting && moviePlayback && isLocalPlayerInsideCinema());
  movieHud.classList.toggle('show', active);
  // Вне элементов плеера курсор скрыт, но мышь по-прежнему вращает камеру.
  // Над кнопками HUD курсор и обычный клик остаются доступны.
  document.body.classList.toggle('movie-projecting', !!isProjecting);
}
const movieSpeedLabel = document.getElementById('movieHudState');
const allInteractables = interactables;
for (const mesh of movieReelMeshes) {
  const worldPosition = mesh.getWorldPosition(new THREE.Vector3());
  registerInteractable(mesh, worldPosition.x, worldPosition.z);
}
const projectorWorldPosition = projectorBody.getWorldPosition(new THREE.Vector3());
registerInteractable(projectorBody, projectorWorldPosition.x, projectorWorldPosition.z);
let heldFilm = null;
let isProjecting = false;
let moviePlayback = null;
let remoteCinemaActive = false;
let latestCinemaRecords = [];
let cinemaWasInside = false;
let cinemaSavedMuted = null;
const movieSpeeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
let movieSpeedIndex = 3;
let heldReelVisual = null;
let heldFilmGroup = null;
let loadedFilmGroup = null;

function makeHandReel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.055, 28), reelMat);
  body.rotation.x = Math.PI / 2; g.add(body);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.065, 20), reelHubMat);
  hub.rotation.x = Math.PI / 2; hub.position.z = 0.035; g.add(hub);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 28), reelHubMat);
  ring.position.z = 0.035; g.add(ring);
  g.position.set(0.42, -0.34, -0.82);
  g.rotation.y = -0.18;
  g.scale.setScalar(0.82);
  g.visible = false;
  camera.add(g);
  return g;
}
heldReelVisual = makeHandReel();

// Use the exact cubic eye design from js/builders.js: black cube, dark bezel,
// square red pupil and a small white glint.
const thiefCubeGeometry = new THREE.BoxGeometry(1, 1, 1);
const thiefCubeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x050507, roughness: 0.25, metalness: 0.16, clearcoat: 0.85
});
const thiefEdgeGeometry = new THREE.EdgesGeometry(thiefCubeGeometry);
const thiefEdgeMaterial = new THREE.LineBasicMaterial({ color: 0x303039 });
const thiefBezelGeometry = new THREE.BoxGeometry(0.46, 0.42, 0.07);
const thiefPupilGeometry = new THREE.BoxGeometry(0.34, 0.32, 0.13);
const thiefGlintGeometry = new THREE.BoxGeometry(0.075, 0.075, 0.035);
const thiefBezelMaterial = new THREE.MeshStandardMaterial({
  color: 0x240707, roughness: 0.36, metalness: 0.12
});
const thiefPupilMaterial = new THREE.MeshBasicMaterial({ color: 0xff1717 });
const thiefGlintMaterial = new THREE.MeshBasicMaterial({ color: 0xffd0d0 });
const thiefAuraCanvas = document.createElement('canvas');
thiefAuraCanvas.width = thiefAuraCanvas.height = 128;
const thiefAuraContext = thiefAuraCanvas.getContext('2d');
const thiefAuraGradient = thiefAuraContext.createRadialGradient(64, 64, 2, 64, 64, 64);
thiefAuraGradient.addColorStop(0, 'rgba(255, 0, 25, 0.48)');
thiefAuraGradient.addColorStop(0.22, 'rgba(255, 0, 18, 0.34)');
thiefAuraGradient.addColorStop(0.58, 'rgba(255, 0, 12, 0.14)');
thiefAuraGradient.addColorStop(1, 'rgba(255, 0, 0, 0)');
thiefAuraContext.fillStyle = thiefAuraGradient;
thiefAuraContext.fillRect(0, 0, 128, 128);
const thiefAuraTexture = new THREE.CanvasTexture(thiefAuraCanvas);
const thiefAuraMaterial = new THREE.SpriteMaterial({
  map: thiefAuraTexture,
  color: 0xff1828,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthTest: false,
  depthWrite: false,
  toneMapped: false
});

function createPursuerEye(lightweight = isMobile) {
  const root = new THREE.Group();
  const phaseVisual = new THREE.Group();
  phaseVisual.name = 'eye-phase-visual';
  phaseVisual.add(new THREE.Mesh(thiefCubeGeometry, thiefCubeMaterial));
  if (!lightweight) phaseVisual.add(new THREE.LineSegments(thiefEdgeGeometry, thiefEdgeMaterial));
  const bezel = new THREE.Mesh(thiefBezelGeometry, thiefBezelMaterial);
  bezel.position.set(0, 0, 0.525);
  phaseVisual.add(bezel);
  const pupil = new THREE.Mesh(thiefPupilGeometry, thiefPupilMaterial);
  pupil.position.set(0, 0, 0.61);
  phaseVisual.add(pupil);
  if (!lightweight) {
    const glint = new THREE.Mesh(thiefGlintGeometry, thiefGlintMaterial);
    glint.position.set(-0.085, 0.09, 0.69);
    phaseVisual.add(glint);
  }
  const aura = new THREE.Sprite(thiefAuraMaterial);
  aura.position.set(0, 0, -0.08);
  const auraSize = isMobile ? 1.85 : 2.8;
  aura.scale.set(auraSize, auraSize, 1);
  aura.renderOrder = 1001;
  phaseVisual.add(aura);
  root.add(phaseVisual);
  root.userData.phaseVisual = phaseVisual;
  root.userData.wallBlockedSeconds = 0;
  root.userData.wallPhase = null;
  root.scale.setScalar(1);
  root.visible = false;
  root.renderOrder = 20;
  return root;
}

const filmThiefEye = createPursuerEye();
scene.add(filmThiefEye);
const remoteFilmThiefEyes = new Map();
const nightmareBackupEyes = [];
let filmThiefState = null;
let filmReturnNotice = null;
let filmReturnNoticeTimer = null;
let projectorRejectTimer = null;
let projectorRejectTexture = null;
let nightmareModeActive = false;
let nightmareRadioWasPlaying = false;
let nightmareRadioSavedVolume = 0;
let nightmareRedOverlay = null;
let nightmareMazePhase = 0;
let nightmareMazeNextShiftAt = 0;
let nightmareStartedAt = 0;
let nightmareTimerLastSecond = -1;
let nightmareTimerHideTimer = null;
let nightmareSavedMobileShadows = null;
let nightmareStamina = 1;
let nightmareStaminaUsed = false;
let nightmareStaminaLastPercent = -1;
let nightmareStaminaBarVisible = false;
let nightmareJumpscareTimer = null;
const nightmareMazeMeshes = [];
const nightmareMazeSegments = [];
const nightmareMazeAnimatingSegments = [];
const nightmareMazeColliders = [];
const nightmareMazeCollisionGrid = new Map();
const NIGHTMARE_COLLISION_CELL_SIZE = 8;
const nightmareMazeMapWalls = [];

function registerNightmareMazeCollider(collider) {
  const keys = [];
  const minCellX = Math.floor(collider.minX / NIGHTMARE_COLLISION_CELL_SIZE);
  const maxCellX = Math.floor(collider.maxX / NIGHTMARE_COLLISION_CELL_SIZE);
  const minCellZ = Math.floor(collider.minZ / NIGHTMARE_COLLISION_CELL_SIZE);
  const maxCellZ = Math.floor(collider.maxZ / NIGHTMARE_COLLISION_CELL_SIZE);
  for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      const key = `${cellX},${cellZ}`;
      let bucket = nightmareMazeCollisionGrid.get(key);
      if (!bucket) nightmareMazeCollisionGrid.set(key, bucket = []);
      bucket.push(collider);
      keys.push(key);
    }
  }
  collider.nightmareGridKeys = keys;
}

function unregisterNightmareMazeCollider(collider) {
  for (const key of collider.nightmareGridKeys || []) {
    const bucket = nightmareMazeCollisionGrid.get(key);
    if (!bucket) continue;
    const index = bucket.indexOf(collider);
    if (index >= 0) bucket.splice(index, 1);
    if (!bucket.length) nightmareMazeCollisionGrid.delete(key);
  }
  collider.nightmareGridKeys = [];
}
const nightmareMazeMaterial = new THREE.MeshStandardMaterial({
  color: 0x250008, roughness: 0.92, metalness: 0.03,
  emissive: 0x2d0008, emissiveIntensity: 0.42
});
const nightmareMazeGeometry = new THREE.BoxGeometry(1, 1, 1);
let nightmareAudioContext = null;
let nightmareMusicGain = null;
let nightmareMusicNodes = [];

function getFilmThiefMapMarkers() {
  const markers = [];
  if (filmThiefEye.visible && filmThiefState) {
    markers.push({ x: filmThiefEye.position.x, z: filmThiefEye.position.z });
  }
  for (const helper of nightmareBackupEyes) {
    if (helper.eye.visible) markers.push({ x: helper.eye.position.x, z: helper.eye.position.z });
  }
  for (const remote of remoteFilmThiefEyes.values()) {
    if (remote.eye.visible) markers.push({ x: remote.eye.position.x, z: remote.eye.position.z });
    for (const helper of remote.backups || []) {
      if (helper.eye.visible) markers.push({ x: helper.eye.position.x, z: helper.eye.position.z });
    }
  }
  return markers;
}

function syncRemoteFilmThiefEyes(records) {
  const activeIds = new Set();
  for (const record of records || []) {
    const state = record?.filmThief;
    if (!record?.id || !state?.active ||
        !Number.isFinite(Number(state.x)) || !Number.isFinite(Number(state.z))) continue;
    const id = String(record.id);
    activeIds.add(id);
    let remote = remoteFilmThiefEyes.get(id);
    if (!remote) {
      const eye = createPursuerEye();
      scene.add(eye);
      remote = { eye, target: new THREE.Vector3(), mode: 'chasing', elapsed: 0, backups: [] };
      remoteFilmThiefEyes.set(id, remote);
    }
    remote.target.set(Number(state.x), Number(state.y) || 2, Number(state.z));
    const nextMode = state.mode === 'vanishing'
      ? 'vanishing'
      : (state.mode === 'searching' ? 'searching' : 'chasing');
    if (nextMode !== remote.mode) {
      remote.mode = nextMode;
      remote.elapsed = 0;
    }
    remote.eye.visible = !(remote.mode === 'vanishing' && remote.elapsed >= 1.15);

    const backupStates = Array.isArray(state.backupEyes) ? state.backupEyes.slice(0, 2) : [];
    while (remote.backups.length < backupStates.length) {
      const helperEye = createPursuerEye();
      scene.add(helperEye);
      remote.backups.push({
        eye: helperEye, target: new THREE.Vector3(),
        mode: 'chasing', elapsed: 0, startScale: 1
      });
    }
    while (remote.backups.length > backupStates.length) {
      const helper = remote.backups.pop();
      scene.remove(helper.eye);
    }
    for (let index = 0; index < backupStates.length; index++) {
      const backup = backupStates[index];
      const helper = remote.backups[index];
      const nextHelperMode = backup.mode === 'vanishing' ? 'vanishing' : 'chasing';
      if (nextHelperMode !== helper.mode) {
        helper.mode = nextHelperMode;
        helper.elapsed = 0;
        helper.startScale = helper.eye.scale.x || 1;
      }
      helper.target.set(
        Number(backup.x) || 0,
        Number(backup.y) || 2,
        Number(backup.z) || 0
      );
    }
  }
  for (const [id, remote] of remoteFilmThiefEyes) {
    if (activeIds.has(id)) continue;
    scene.remove(remote.eye);
    for (const helper of remote.backups || []) scene.remove(helper.eye);
    remoteFilmThiefEyes.delete(id);
  }
}

function updateRemoteFilmThiefEyes(dt) {
  for (const [id, remote] of remoteFilmThiefEyes) {
    const eye = remote.eye;
    const owner = remotePlayers.get(id);
    const target = owner?.root?.position || remote.target;
    eye.position.lerp(remote.target, 1 - Math.exp(-dt * 12));
    eye.lookAt(target.x, target.y + 1.1, target.z);
    if (remote.mode === 'vanishing') {
      remote.elapsed += dt;
      const progress = THREE.MathUtils.clamp(remote.elapsed / 1.15, 0, 1);
      if (progress >= 1) {
        eye.visible = false;
      } else {
        eye.rotation.z += dt * (10 + progress * 18);
        eye.rotation.x += dt * 5;
        eye.scale.setScalar(Math.pow(1 - progress, 1.5));
        eye.position.y += dt * (1.2 + progress * 2.8);
      }
    } else {
      eye.rotation.z = Math.sin(performance.now() * 0.004 + id.length) * 0.08;
      eye.scale.setScalar(0.96 + Math.sin(performance.now() * 0.006) * 0.035);
    }
    for (let index = 0; index < (remote.backups || []).length; index++) {
      const helper = remote.backups[index];
      helper.eye.position.lerp(helper.target, 1 - Math.exp(-dt * 10));
      helper.eye.lookAt(target.x, target.y + 1.05, target.z);
      if (helper.mode === 'vanishing') {
        helper.elapsed += dt;
        const progress = THREE.MathUtils.clamp(helper.elapsed / 1.18, 0, 1);
        helper.eye.rotation.z += dt * (13 + progress * 24);
        helper.eye.rotation.x += dt * (5 + progress * 7);
        helper.eye.rotation.y += dt * 4;
        helper.eye.position.y += dt * (0.9 + progress * 3.5);
        helper.eye.scale.setScalar(helper.startScale * (1 - progress) * (1 - progress));
        if (progress >= 1) helper.eye.visible = false;
      } else {
        helper.eye.rotation.z = Math.sin(performance.now() * 0.004 + id.length + index * 2.2) * 0.1;
      }
    }
  }
}

function removeNightmareMaze() {
  const mapWallSet = new Set(nightmareMazeMapWalls);
  nightmareMazeColliders.forEach(unregisterNightmareMazeCollider);
  for (let index = mapWalls.length - 1; index >= 0; index--) {
    if (mapWallSet.has(mapWalls[index])) mapWalls.splice(index, 1);
  }
  nightmareMazeMeshes.forEach(mesh => scene.remove(mesh));
  nightmareMazeMeshes.length = 0;
  nightmareMazeSegments.length = 0;
  nightmareMazeAnimatingSegments.length = 0;
  nightmareMazeColliders.length = 0;
  nightmareMazeMapWalls.length = 0;
  nightmareMazeNextShiftAt = 0;
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}

function regenerateNightmareMaze() {
  removeNightmareMaze();
  nightmareMazePhase += 1;

  // Pac-Man-style connected grid: randomized depth-first carving creates
  // one continuous maze; a few extra links keep each layout replayable.
  const bounds = WHEELCHAIR_GRID_BOUNDS;
  const tileSize = Math.max(12.5, Math.min(16.5, CELL_SIZE * 0.52));
  const columns = Math.max(3, Math.floor((bounds.maxX - bounds.minX) / tileSize));
  const rows = Math.max(3, Math.floor((bounds.maxZ - bounds.minZ) / tileSize));
  const cellW = (bounds.maxX - bounds.minX) / columns;
  const cellH = (bounds.maxZ - bounds.minZ) / rows;
  let seed = (nightmareMazePhase * 2654435761) >>> 0;
  const random = () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const cells = Array.from({ length: rows * columns }, () => ({
    visited: false, links: [false, false, false, false]
  }));
  const directions = [
    { dx: 0, dz: -1, opposite: 2 },
    { dx: 1, dz: 0, opposite: 3 },
    { dx: 0, dz: 1, opposite: 0 },
    { dx: -1, dz: 0, opposite: 1 }
  ];
  const indexOf = (x, z) => z * columns + x;
  const stack = [{ x: Math.floor(random() * columns), z: Math.floor(random() * rows) }];
  cells[indexOf(stack[0].x, stack[0].z)].visited = true;
  while (stack.length) {
    const current = stack[stack.length - 1];
    const options = directions.map((direction, dir) => ({
      ...direction, dir,
      x: current.x + direction.dx,
      z: current.z + direction.dz
    })).filter(next =>
      next.x >= 0 && next.x < columns &&
      next.z >= 0 && next.z < rows &&
      !cells[indexOf(next.x, next.z)].visited
    );
    if (!options.length) { stack.pop(); continue; }
    const next = options[Math.floor(random() * options.length)];
    cells[indexOf(current.x, current.z)].links[next.dir] = true;
    cells[indexOf(next.x, next.z)].links[next.opposite] = true;
    cells[indexOf(next.x, next.z)].visited = true;
    stack.push({ x: next.x, z: next.z });
  }
  const linkCount = cell => cell.links.reduce((count, linked) => count + (linked ? 1 : 0), 0);
  const openPassage = (x, z, directionIndex) => {
    const direction = directions[directionIndex];
    const nextX = x + direction.dx;
    const nextZ = z + direction.dz;
    if (nextX < 0 || nextX >= columns || nextZ < 0 || nextZ >= rows) return;
    cells[indexOf(x, z)].links[directionIndex] = true;
    cells[indexOf(nextX, nextZ)].links[direction.opposite] = true;
  };

  // Frequent extra links make the maze a network of routes, not a chain of dead ends.
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < columns; x++) {
      if (x + 1 < columns && !cells[indexOf(x, z)].links[1] && random() < 0.34) {
        openPassage(x, z, 1);
      }
      if (z + 1 < rows && !cells[indexOf(x, z)].links[2] && random() < 0.34) {
        openPassage(x, z, 2);
      }
    }
  }

  // Every cell has at least two exits, so random layouts cannot create sealed dead-end pockets.
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < columns; x++) {
      const cell = cells[indexOf(x, z)];
      if (linkCount(cell) >= 2) continue;
      const candidates = directions.map((direction, dir) => ({
        direction, dir, x: x + direction.dx, z: z + direction.dz
      })).filter(next =>
        next.x >= 0 && next.x < columns &&
        next.z >= 0 && next.z < rows &&
        !cell.links[next.dir]
      );
      candidates.sort((a, b) =>
        linkCount(cells[indexOf(a.x, a.z)]) - linkCount(cells[indexOf(b.x, b.z)])
      );
      if (candidates.length) openPassage(x, z, candidates[0].dir);
    }
  }

  // Carve a 2x2 open plaza around the player's current tile: there is always room to turn and sprint.
  const playerCellX = THREE.MathUtils.clamp(
    Math.floor((camera.position.x - bounds.minX) / cellW), 0, columns - 1
  );
  const playerCellZ = THREE.MathUtils.clamp(
    Math.floor((camera.position.z - bounds.minZ) / cellH), 0, rows - 1
  );
  const plazaX = THREE.MathUtils.clamp(playerCellX, 0, columns - 2);
  const plazaZ = THREE.MathUtils.clamp(playerCellZ, 0, rows - 2);
  openPassage(plazaX, plazaZ, 1);
  openPassage(plazaX, plazaZ, 2);
  openPassage(plazaX + 1, plazaZ, 2);
  openPassage(plazaX, plazaZ + 1, 1);

  const wallThickness = Math.max(0.34, Math.min(0.42, Math.min(cellW, cellH) * 0.035));
  const addWall = (x, z, horizontal, length) => {
    const wallWidth = horizontal ? length : wallThickness;
    const wallDepth = horizontal ? wallThickness : length;
    const minX = x - wallWidth / 2, maxX = x + wallWidth / 2;
    const minZ = z - wallDepth / 2, maxZ = z + wallDepth / 2;
    const overlaps = (px, pz, radius) => {
      const nx = THREE.MathUtils.clamp(px, minX, maxX);
      const nz = THREE.MathUtils.clamp(pz, minZ, maxZ);
      return Math.hypot(px - nx, pz - nz) < radius;
    };
    if (overlaps(camera.position.x, camera.position.z, 2.8) ||
        (filmThiefEye.visible && overlaps(filmThiefEye.position.x, filmThiefEye.position.z, 2.2))) return;
    for (const t of [-0.38, 0, 0.38]) {
      const px = x + (horizontal ? t * length : 0);
      const pz = z + (horizontal ? 0 : t * length);
      if (checkCollision(px, pz, 0.34, 0.24, false)) return;
    }
    const mesh = new THREE.Mesh(nightmareMazeGeometry, nightmareMazeMaterial);
    mesh.position.set(x, 1.425, z);
    mesh.scale.set(wallWidth, 2.85, wallDepth);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);
    nightmareMazeMeshes.push(mesh);
    const collider = {
      minX, maxX, minZ, maxZ, minY: 0, maxY: 2.85, enabled: true
    };
    nightmareMazeColliders.push(collider);
    registerNightmareMazeCollider(collider);
    const mapWall = { x, z, w: wallWidth, d: wallDepth };
    mapWalls.push(mapWall);
    nightmareMazeMapWalls.push(mapWall);
    nightmareMazeSegments.push({
      mesh, collider, mapWall, x, z, horizontal, tileSize: Math.min(cellW, cellH),
      baseLength: length, wallThickness, currentHeight: 2.85,
      fromHeight: 2.85, targetHeight: 2.85, isOpen: false,
      transitionStart: 0, transitionDuration: 1500
    });
  };

  // Extend each segment so adjacent edges overlap at corners instead of leaving pinholes.
  const wallLengthX = cellW + wallThickness;
  const wallLengthZ = cellH + wallThickness;
  // Closed edges between adjacent cells become straight, aligned wall runs.
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < columns; x++) {
      const cell = cells[indexOf(x, z)];
      const centerX = bounds.minX + (x + 0.5) * cellW;
      const centerZ = bounds.minZ + (z + 0.5) * cellH;
      if (z === 0 || !cell.links[0]) {
        addWall(centerX, centerZ - cellH / 2, true, wallLengthX);
      }
      if (x === 0 || !cell.links[3]) {
        addWall(centerX - cellW / 2, centerZ, false, wallLengthZ);
      }
    }
  }
  // Close the far edges of the grid.
  for (let x = 0; x < columns; x++) {
    const centerX = bounds.minX + (x + 0.5) * cellW;
    addWall(centerX, bounds.maxZ, true, wallLengthX);
  }
  for (let z = 0; z < rows; z++) {
    const centerZ = bounds.minZ + (z + 0.5) * cellH;
    addWall(bounds.maxX, centerZ, false, wallLengthZ);
  }

  nightmareMazeNextShiftAt = performance.now() + (isMobile ? 14500 : 10500);
  if (typeof wheelchairWalkabilityCache !== 'undefined') wheelchairWalkabilityCache.clear();
}

function scheduleNightmareMazeChange(now) {
  if (!nightmareMazeSegments.length) {
    nightmareMazeNextShiftAt = now + 9800;
    return;
  }

  nightmareMazePhase += 1;
  const closedCandidates = [];
  const openCandidates = [];
  for (let index = 0; index < nightmareMazeSegments.length; index++) {
    const segment = nightmareMazeSegments[index];
    if (segment.transitionStart) continue;
    const playerDistance = Math.hypot(segment.x - camera.position.x, segment.z - camera.position.z);
    const eyeDistance = filmThiefEye.visible
      ? Math.hypot(segment.x - filmThiefEye.position.x, segment.z - filmThiefEye.position.z)
      : Infinity;
    if (playerDistance < 4.2 || eyeDistance < 3.2) continue;

    const value = Math.sin(
      (index + 1) * 127.1 + (nightmareMazePhase + 1) * 311.7 + 53.9
    ) * 43758.5453;
    const candidate = { segment, rank: value - Math.floor(value) };
    (segment.isOpen ? openCandidates : closedCandidates).push(candidate);
  }

  // Change at most four gates per cycle. This keeps both CPU work and
  // per-frame animation bounded on desktop and mobile devices.
  closedCandidates.sort((a, b) => a.rank - b.rank);
  openCandidates.sort((a, b) => a.rank - b.rank);
  const gatesPerDirection = isMobile ? 1 : 2;
  const gatesToOpen = closedCandidates.slice(0, gatesPerDirection);
  const gatesToClose = openCandidates.slice(-gatesPerDirection);
  const beginGateTransition = (candidate, open) => {
    const segment = candidate.segment;
    segment.isOpen = open;
    segment.fromHeight = segment.currentHeight;
    segment.targetHeight = open ? 0.06 : 2.85;
    segment.transitionStart = now;
    segment.transitionDuration = 1500;
    // Opened gates stop blocking immediately; a closing gate starts blocking
    // only when it has visibly risen back to full height.
    if (open) {
      segment.collider.enabled = false;
      segment.mapWall.enabled = false;
    }
    nightmareMazeAnimatingSegments.push(segment);
  };

  gatesToOpen.forEach(candidate => beginGateTransition(candidate, true));
  gatesToClose.forEach(candidate => beginGateTransition(candidate, false));
  nightmareMazeNextShiftAt = now + (isMobile ? 14500 : 9800);
}

function ensureNightmareAudioContext() {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!nightmareAudioContext || nightmareAudioContext.state === 'closed') {
    try { nightmareAudioContext = new AudioContextCtor(); }
    catch (error) { console.info('Horror audio unavailable:', error); return null; }
  }
  if (nightmareAudioContext.state === 'suspended') {
    nightmareAudioContext.resume().catch(() => {});
  }
  return nightmareAudioContext;
}

function startNightmareMusic() {
  const context = ensureNightmareAudioContext();
  if (!context || nightmareMusicGain) return;
  context.resume().catch(error => console.info('Не удалось запустить кошмарную музыку:', error));
  const now = context.currentTime;
  const master = context.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.52, now + 1.0);
  master.connect(context.destination);
  nightmareMusicGain = master;
  nightmareMusicNodes = [master];

  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(620, now);
  filter.Q.setValueAtTime(2.2, now);
  filter.connect(master);
  nightmareMusicNodes.push(filter);

  // Detuned low notes create an audible dissonant drone, with harmonics that
  // remain audible on small phone speakers.
  [73.42, 77.78, 110, 146.83, 220, 293.66].forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const voiceGain = context.createGain();
    oscillator.type = index < 2 ? 'sawtooth' : (index === 2 ? 'triangle' : 'sine');
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.detune.setValueAtTime(index === 1 ? -13 : (index === 3 ? 7 : 0), now);
    const volume = [0.15, 0.12, 0.10, 0.07, 0.05, 0.035][index];
    voiceGain.gain.setValueAtTime(volume, now);
    oscillator.connect(voiceGain);
    voiceGain.connect(filter);
    oscillator.start(now);
    nightmareMusicNodes.push(oscillator, voiceGain);
  });

  const pulse = context.createOscillator();
  const pulseGain = context.createGain();
  pulse.type = 'sine';
  pulse.frequency.setValueAtTime(0.19, now);
  pulseGain.gain.setValueAtTime(170, now);
  pulse.connect(pulseGain);
  pulseGain.connect(filter.frequency);
  pulse.start(now);
  nightmareMusicNodes.push(pulse, pulseGain);
}

function stopNightmareMusic() {
  const context = nightmareAudioContext;
  const oldGain = nightmareMusicGain;
  const oldNodes = nightmareMusicNodes.slice();
  if (!context || !oldGain) return;
  const now = context.currentTime;
  oldGain.gain.cancelScheduledValues(now);
  oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
  oldGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
  oldNodes.forEach(node => {
    if (node !== oldGain && typeof node.stop === 'function') {
      try { node.stop(now + 1.15); } catch (_) {}
    }
  });
  nightmareMusicGain = null;
  nightmareMusicNodes = [];
  window.setTimeout(() => oldNodes.forEach(node => {
    try { if (typeof node.disconnect === 'function') node.disconnect(); } catch (_) {}
  }), 1350);
}

function setRemoteNightmareFaces() {
  for (const avatar of remotePlayers.values()) {
    const showNightmare = nightmareModeActive || !!avatar.targetNightmare;
    if (avatar.normalFace) avatar.normalFace.visible = !showNightmare;
    if (avatar.nightmareFace) avatar.nightmareFace.visible = showNightmare;
  }
}

function pauseGalleryRadioForNightmare() {
  nightmareRadioWasPlaying = galleryRadioStarted;
  nightmareRadioSavedVolume = Number.isFinite(galleryRadio.volume)
    ? galleryRadio.volume
    : galleryRadioCurrentVolume;
  if (nightmareRadioWasPlaying) galleryRadio.pause();
}

function resumeGalleryRadioAfterNightmare() {
  const shouldResume = nightmareRadioWasPlaying;
  nightmareRadioWasPlaying = false;
  if (!shouldResume) return;

  galleryRadioCurrentVolume = Math.max(0, Math.min(RADIO_MAX_VOLUME, nightmareRadioSavedVolume));
  galleryRadio.volume = galleryRadioCurrentVolume;
  const playAttempt = galleryRadio.play();
  if (playAttempt && typeof playAttempt.catch === 'function') {
    playAttempt.catch(error => {
      galleryRadioStarted = false;
      console.warn('Не удалось возобновить фоновое радио после кошмара:', error);
    });
  }
}

function formatNightmareElapsed(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => String(value).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

function updateNightmareTimer(now = performance.now()) {
  if (!nightmareStartedAt || !nightmareTimerElement) return;
  const seconds = Math.floor((now - nightmareStartedAt) / 1000);
  if (seconds === nightmareTimerLastSecond) return;
  nightmareTimerLastSecond = seconds;
  nightmareTimerElement.textContent = `ГЛАЗ · ${formatNightmareElapsed(seconds)}`;
  nightmareTimerElement.classList.add('show');
}

function startNightmareTimer() {
  if (nightmareTimerHideTimer) {
    window.clearTimeout(nightmareTimerHideTimer);
    nightmareTimerHideTimer = null;
  }
  nightmareStartedAt = performance.now();
  nightmareTimerLastSecond = -1;
  if (nightmareTimerElement) {
    nightmareTimerElement.classList.remove('finished');
    nightmareTimerElement.classList.add('show');
  }
  updateNightmareTimer(nightmareStartedAt);
}

function finishNightmareTimer() {
  if (!nightmareStartedAt) return;
  const elapsed = Math.floor((performance.now() - nightmareStartedAt) / 1000);
  if (nightmareTimerElement) {
    nightmareTimerElement.textContent = `ВРЕМЯ · ${formatNightmareElapsed(elapsed)}`;
    nightmareTimerElement.classList.add('show', 'finished');
  }
  nightmareStartedAt = 0;
  nightmareTimerLastSecond = -1;
  if (nightmareTimerHideTimer) window.clearTimeout(nightmareTimerHideTimer);
  nightmareTimerHideTimer = window.setTimeout(() => {
    if (!nightmareModeActive && nightmareTimerElement) {
      nightmareTimerElement.classList.remove('show', 'finished');
    }
    nightmareTimerHideTimer = null;
  }, 4200);
}

function updateNightmareStamina(dt, isMoving, runRequested) {
  if (!nightmareModeActive) return false;

  if (runRequested && isMoving && nightmareStamina > 0) {
    nightmareStamina = Math.max(0, nightmareStamina - dt / 6.2);
    nightmareStaminaUsed = true;
  } else if (!isMoving) {
    nightmareStamina = Math.min(1, nightmareStamina + dt / 7.5);
  }

  if (!nightmareStaminaBarVisible && nightmareStaminaUsed && nightmareStamina < 0.995) {
    nightmareStaminaBarVisible = true;
    nightmareStaminaElement?.classList.add('show');
  } else if (nightmareStaminaBarVisible && nightmareStamina >= 0.999) {
    nightmareStamina = 1;
    nightmareStaminaUsed = false;
    nightmareStaminaBarVisible = false;
    nightmareStaminaElement?.classList.remove('show', 'exhausted');
  }

  const percent = Math.round(nightmareStamina * 100);
  if (nightmareStaminaElement && percent !== nightmareStaminaLastPercent) {
    nightmareStaminaLastPercent = percent;
    if (nightmareStaminaFill) {
      nightmareStaminaFill.style.transform = `scaleX(${nightmareStamina.toFixed(3)})`;
    }
    nightmareStaminaElement.setAttribute('aria-valuenow', String(percent));
    nightmareStaminaElement.classList.toggle('exhausted', percent <= 15);
  }
  return runRequested && isMoving && nightmareStamina > 0.001;
}

function resetNightmareStamina() {
  nightmareStamina = 1;
  nightmareStaminaUsed = false;
  nightmareStaminaLastPercent = -1;
  nightmareStaminaBarVisible = false;
  if (nightmareStaminaElement) {
    nightmareStaminaElement.classList.remove('show', 'exhausted');
    nightmareStaminaElement.setAttribute('aria-valuenow', '100');
  }
  if (nightmareStaminaFill) nightmareStaminaFill.style.transform = 'scaleX(1)';
}

function startNightmareMode() {
  if (nightmareModeActive) return;
  nightmareModeActive = true;
  resetNightmareStamina();
  startNightmareTimer();
  pauseGalleryRadioForNightmare();
  if (!nightmareRedOverlay) {
    nightmareRedOverlay = document.createElement('div');
    nightmareRedOverlay.className = 'nightmare-red-overlay';
    document.getElementById('game').appendChild(nightmareRedOverlay);
  }
  nightmareRedOverlay.classList.add('active');
  renderer.domElement.style.filter = isMobile ? '' : 'brightness(.42) contrast(1.25) saturate(1.12)';
  if (isMobile) {
    nightmareSavedMobileShadows = {
      rendererEnabled: renderer.shadowMap.enabled,
      directionalEnabled: dirLight.castShadow
    };
    renderer.shadowMap.enabled = false;
    dirLight.castShadow = false;
  }
  startNightmareMusic();
  regenerateNightmareMaze();
  setRemoteNightmareFaces();
}

function stopNightmareMode() {
  if (!nightmareModeActive) return;
  nightmareModeActive = false;
  resetNightmareStamina();
  finishNightmareTimer();
  renderer.domElement.style.filter = '';
  if (nightmareSavedMobileShadows) {
    renderer.shadowMap.enabled = nightmareSavedMobileShadows.rendererEnabled;
    dirLight.castShadow = nightmareSavedMobileShadows.directionalEnabled;
    nightmareSavedMobileShadows = null;
  }
  nightmareRedOverlay?.classList.remove('active');
  stopNightmareMusic();
  removeNightmareMaze();
  resumeGalleryRadioAfterNightmare();
  setRemoteNightmareFaces();
}

function updateNightmareMode() {
  if (!nightmareModeActive) return;
  const now = performance.now();
  if (!isMobile) {
    const pulse = 0.40 + (Math.sin(now * 0.0026) + 1) * 0.025;
    renderer.domElement.style.filter = `brightness(${pulse.toFixed(3)}) contrast(1.2) saturate(1.12)`;
  }
  updateNightmareTimer(now);

  if (nightmareMazeNextShiftAt && now >= nightmareMazeNextShiftAt) {
    scheduleNightmareMazeChange(now);
  }

  // Only a handful of active gates are animated; the rest of the maze is
  // completely untouched between layout changes.
  for (let index = nightmareMazeAnimatingSegments.length - 1; index >= 0; index--) {
    const segment = nightmareMazeAnimatingSegments[index];
    const progress = THREE.MathUtils.clamp(
      (now - segment.transitionStart) / segment.transitionDuration,
      0, 1
    );
    const eased = progress * progress * (3 - 2 * progress);
    const height = segment.fromHeight + (segment.targetHeight - segment.fromHeight) * eased;
    segment.currentHeight = height;
    segment.mesh.scale.y = height;
    segment.mesh.position.y = height / 2;

    if (progress >= 1) {
      segment.currentHeight = segment.targetHeight;
      segment.mesh.scale.y = segment.targetHeight;
      segment.mesh.position.y = segment.targetHeight / 2;
      if (!segment.isOpen) {
        segment.collider.enabled = true;
        segment.mapWall.enabled = true;
      }
      segment.transitionStart = 0;
      nightmareMazeAnimatingSegments.splice(index, 1);
    }
  }
}

function startFilmThief(reason) {
  if (!heldFilm) return;
  if (filmThiefState) {
    if (reason === 'deleted') filmThiefState.reason = reason;
    return;
  }

  camera.updateMatrixWorld(true);
  const direction = camera.getWorldDirection(new THREE.Vector3());
  direction.y = 0;
  if (direction.lengthSq() < 0.001) direction.set(0, 0, -1);
  direction.normalize();
  const right = new THREE.Vector3(-direction.z, 0, direction.x).normalize();
  const spawnY = Math.max(1.85, camera.position.y + 0.12);
  const spawnCandidates = [
    camera.position.clone().addScaledVector(direction, 4.2).addScaledVector(right, 0.9),
    camera.position.clone().addScaledVector(direction, 3.8).addScaledVector(right, -1.15),
    camera.position.clone().addScaledVector(right, 3.5),
    camera.position.clone().addScaledVector(right, -3.5),
    camera.position.clone().addScaledVector(direction, -3.1)
  ];
  let spawn = spawnCandidates.find(point =>
    !checkCollision(point.x, point.z, spawnY + 0.55, 0.58)
  );
  if (!spawn) {
    for (const radius of [1.5, 2.2, 3.0, 3.8, 4.6]) {
      for (let index = 0; index < 24 && !spawn; index++) {
        const angle = (index / 24) * Math.PI * 2;
        const candidate = camera.position.clone().add(
          new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
        );
        if (!checkCollision(candidate.x, candidate.z, spawnY + 0.55, 0.58)) spawn = candidate;
      }
    }
  }
  // The player's current position is itself collision-free; this last resort
  // keeps the pursuer visible if the surrounding corridors are temporarily sealed.
  if (!spawn) spawn = camera.position.clone().addScaledVector(right, 0.9);
  filmThiefEye.position.set(spawn.x, spawnY, spawn.z);
  filmThiefEye.lookAt(camera.position);
  filmThiefEye.scale.setScalar(1);
  filmThiefEye.visible = true;
  filmThiefState = {
    reason, mode: 'chasing', elapsed: 0,
    path: [], pathRefreshAt: 0,
    lastSeenPosition: camera.position.clone(),
    searchTarget: camera.position.clone(),
    sightCheckAt: 0,
    searchStartedAt: 0,
    nextSearchAt: 0,
    lastPlayerSample: camera.position.clone(),
    lastPlayerSampleAt: performance.now(),
    playerNoiseUntil: 0,
    playerMovementUntil: 0,
    lastHeardEstimateAt: 0,
    reinforcementsCalled: false
  };
  startNightmareMode();
  if (isMobile && !mobile.runToggle) {
    const runButton = document.getElementById('mobileRun');
    if (runButton) runButton.textContent = 'RUN AWAY';
  }
  publishLocalMultiplayerState();
}

function stopFilmThief() {
  removeNightmareBackupEyes();
  filmThiefState = null;
  filmThiefEye.visible = false;
  stopNightmareMode();
  if (isMobile) {
    const runButton = document.getElementById('mobileRun');
    if (runButton) runButton.textContent = mobile.runToggle ? 'RUN: ON' : 'RUN: OFF';
  }
}

function beginFilmThiefVanish(reason = 'released') {
  if (!filmThiefState) {
    stopNightmareMode();
    return;
  }
  for (const helper of nightmareBackupEyes) {
    helper.mode = 'vanishing';
    helper.vanishElapsed = 0;
    helper.startScale = helper.eye.scale.x || 1;
    helper.path.length = 0;
  }
  filmThiefState.mode = 'vanishing';
  filmThiefState.vanishReason = reason;
  filmThiefState.elapsed = 0;
  filmThiefState.startScale = filmThiefEye.scale.x || 1;
  stopNightmareMode();
  if (isMobile) {
    const runButton = document.getElementById('mobileRun');
    if (runButton) runButton.textContent = mobile.runToggle ? 'RUN: ON' : 'RUN: OFF';
  }
  publishLocalMultiplayerState();
}

function resetEyePhaseVisual(eye) {
  const visual = eye.userData.phaseVisual;
  if (!visual) return;
  visual.position.set(0, 0, 0);
  visual.rotation.set(0, 0, 0);
  visual.scale.set(1, 1, 1);
}

function animateEyePhaseVisual(eye, phase, dt) {
  const visual = eye.userData.phaseVisual;
  if (!visual) return;
  const progress = THREE.MathUtils.clamp(phase.elapsed / phase.duration, 0, 1);
  const pulse = Math.sin(Math.PI * progress);
  // The eye twists edge-on, stretches into a slit, then snaps back out of the wall.
  visual.rotation.z += dt * (18 + pulse * 17) * phase.spin;
  visual.rotation.x += dt * (7 + pulse * 9);
  visual.rotation.y += dt * (5 + pulse * 13);
  visual.scale.set(
    1 - pulse * 0.88,
    1 + pulse * 0.72,
    1 - pulse * 0.58
  );
  visual.position.set(
    Math.sin(progress * Math.PI * 2) * 0.16,
    Math.sin(progress * Math.PI) * 0.2,
    Math.sin(progress * Math.PI * 2) * 0.32
  );
}

function moveEyeWithCollision(eye, target, speed, dt) {
  const dx = target.x - eye.position.x;
  const dz = target.z - eye.position.z;
  let distance = Math.hypot(dx, dz);
  const state = eye.userData || (eye.userData = {});

  if (state.wallPhase) {
    const phase = state.wallPhase;
    phase.elapsed += dt;
    if (distance < 0.001) {
      // Keep drifting along the entry direction if the waypoint changes at the wall.
      distance = 1;
    } else {
      phase.directionX = dx / distance;
      phase.directionZ = dz / distance;
    }
    const phaseStep = Math.min(distance, speed * dt * 1.42);
    eye.position.x += phase.directionX * phaseStep;
    eye.position.z += phase.directionZ * phaseStep;
    eye.position.y += (target.y - eye.position.y) * Math.min(1, dt * 2.8);
    animateEyePhaseVisual(eye, phase, dt);

    const hasClearedWall = !checkCollision(
      eye.position.x, eye.position.z, eye.position.y + 0.58, 0.52
    );
    if ((phase.elapsed >= 0.48 && hasClearedWall) || phase.elapsed >= 2.35) {
      state.wallPhase = null;
      state.wallBlockedSeconds = 0;
      resetEyePhaseVisual(eye);
    }
    return;
  }

  if (distance < 0.001) {
    state.wallBlockedSeconds = 0;
    return;
  }
  const startX = eye.position.x;
  const startZ = eye.position.z;
  const step = Math.min(distance, speed * dt);
  const nextX = startX + (dx / distance) * step;
  const nextZ = startZ + (dz / distance) * step;

  // Route waypoints are normally clear. If both axes stop making progress,
  // the eye briefly phases through the obstruction rather than remaining trapped.
  if (!checkCollision(nextX, startZ, eye.position.y + 0.58, 0.52)) {
    eye.position.x = nextX;
  }
  if (!checkCollision(eye.position.x, nextZ, eye.position.y + 0.58, 0.52)) {
    eye.position.z = nextZ;
  }
  eye.position.y += (target.y - eye.position.y) * Math.min(1, dt * 2.8);

  const moved = Math.hypot(eye.position.x - startX, eye.position.z - startZ);
  if (distance > 0.85 && moved < Math.max(0.012, step * 0.2)) {
    state.wallBlockedSeconds = (state.wallBlockedSeconds || 0) + dt;
  } else {
    state.wallBlockedSeconds = 0;
  }

  if (state.wallBlockedSeconds >= 0.9) {
    const directionLength = Math.max(0.001, distance);
    state.wallPhase = {
      elapsed: 0,
      duration: 1.05,
      directionX: dx / directionLength,
      directionZ: dz / directionLength,
      spin: eye.position.x + eye.position.z >= 0 ? 1 : -1
    };
    state.wallBlockedSeconds = 0;
  }
}

function moveFilmThiefWithCollision(target, speed, dt) {
  moveEyeWithCollision(filmThiefEye, target, speed, dt);
}

function removeNightmareBackupEyes() {
  for (const helper of nightmareBackupEyes) {
    helper.eye.visible = false;
    scene.remove(helper.eye);
  }
  nightmareBackupEyes.length = 0;
}

function chooseNightmareBackupLureTarget(helper, now) {
  const forward = camera.getWorldDirection(new THREE.Vector3());
  forward.y = 0;
  if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
  forward.normalize();
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const sideDistance = helper.side * (4.5 + Math.random() * 2.5);
  const aheadDistance = 6 + Math.random() * 4;
  const candidates = [
    camera.position.clone().addScaledVector(forward, aheadDistance).addScaledVector(right, sideDistance),
    camera.position.clone().addScaledVector(forward, -aheadDistance).addScaledVector(right, sideDistance),
    camera.position.clone().addScaledVector(right, sideDistance * 1.55)
  ];

  let chosen = null;
  for (const candidate of candidates) {
    if (Math.hypot(candidate.x - camera.position.x, candidate.z - camera.position.z) < 4.5) continue;
    if (checkCollision(candidate.x, candidate.z, camera.position.y + 0.58, 0.5)) continue;
    chosen = candidate;
    break;
  }
  if (!chosen) {
    const angle = Math.atan2(forward.z, forward.x) + helper.side * 0.8;
    chosen = camera.position.clone().add(new THREE.Vector3(Math.cos(angle) * 6, 0, Math.sin(angle) * 6));
  }

  helper.target.set(chosen.x, camera.position.y + 0.05, chosen.z);
  helper.path = [];
  // On phones, stagger the expensive A* refreshes so two reinforcements never run it together.
  helper.pathRefreshAt = isMobile
    ? now + 1900 + (helper.side > 0 ? 1250 : 0)
    : 0;
  helper.nextLureAt = now + 4200 + Math.random() * 1800;
}

function summonNightmareBackupEyes(now) {
  if (!filmThiefState || filmThiefState.reinforcementsCalled) return;
  filmThiefState.reinforcementsCalled = true;

  for (const side of [-1, 1]) {
    const eye = createPursuerEye();
    scene.add(eye);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const anchor = filmThiefState.lastSeenPosition || camera.position;
    const candidates = [
      anchor.clone().addScaledVector(right, side * 8).addScaledVector(forward, -3),
      anchor.clone().addScaledVector(right, side * 6).addScaledVector(forward, 4),
      camera.position.clone().addScaledVector(right, side * 5).addScaledVector(forward, -4)
    ];
    let spawn = candidates.find(point =>
      !checkCollision(point.x, point.z, camera.position.y + 0.58, 0.5) &&
      Math.hypot(point.x - filmThiefEye.position.x, point.z - filmThiefEye.position.z) > 3.2
    );
    if (!spawn) spawn = candidates[candidates.length - 1];
    eye.position.set(spawn.x, Math.max(1.9, camera.position.y + 0.1), spawn.z);
    eye.lookAt(camera.position);
    eye.visible = true;

    const helper = {
      eye, side,
      target: new THREE.Vector3(),
      waypoint: new THREE.Vector3(),
      path: [],
      pathRefreshAt: 0,
      nextLureAt: now,
      elapsed: 0,
      vanishElapsed: 0,
      startScale: 1,
      mode: 'chasing'
    };
    nightmareBackupEyes.push(helper);
    chooseNightmareBackupLureTarget(helper, now + side * 180);
  }

  publishLocalMultiplayerState();
}

function updateNightmareBackupEyes(dt, now) {
  for (let index = nightmareBackupEyes.length - 1; index >= 0; index--) {
    const helper = nightmareBackupEyes[index];
    if (helper.mode === 'vanishing') {
      helper.vanishElapsed += dt;
      const progress = THREE.MathUtils.clamp(helper.vanishElapsed / 1.18, 0, 1);
      helper.eye.rotation.z += dt * (13 + progress * 24);
      helper.eye.rotation.x += dt * (5 + progress * 7);
      helper.eye.rotation.y += dt * 4;
      helper.eye.position.y += dt * (0.9 + progress * 3.5);
      helper.eye.scale.setScalar(helper.startScale * (1 - progress) * (1 - progress));
      if (progress >= 1) {
        helper.eye.visible = false;
        scene.remove(helper.eye);
        nightmareBackupEyes.splice(index, 1);
      }
      continue;
    }

    helper.elapsed += dt;
    const distanceToLure = Math.hypot(
      helper.eye.position.x - helper.target.x,
      helper.eye.position.z - helper.target.z
    );
    if (now >= helper.nextLureAt && distanceToLure < 2.2) {
      chooseNightmareBackupLureTarget(helper, now);
    }
    if (!helper.pathRefreshAt || now >= helper.pathRefreshAt) {
      const route = findWheelchairPath(helper.eye.position, helper.target);
      helper.path = route || [];
      helper.pathRefreshAt = now + (isMobile ? 5600 + (helper.side > 0 ? 1200 : 0) : 1800);
    }
    while (helper.path.length &&
        Math.hypot(
          helper.path[0].x - helper.eye.position.x,
          helper.path[0].z - helper.eye.position.z
        ) < 0.38) {
      helper.path.shift();
    }
    const routePoint = helper.path[0];
    const destination = routePoint
      ? helper.waypoint.set(routePoint.x, helper.target.y, routePoint.z)
      : helper.target;
    moveEyeWithCollision(helper.eye, destination, isMobile ? 2.8 : 3.25, dt);
    helper.eye.lookAt(camera.position);
    helper.eye.rotation.z = Math.sin(helper.elapsed * 5.2 + helper.side) * 0.1;
    helper.eye.scale.setScalar(0.98 + Math.sin(helper.elapsed * 5.5) * 0.025);
  }
}

function showFilmReturnNotice() {
  if (!filmReturnNotice) {
    filmReturnNotice = document.createElement('div');
    filmReturnNotice.className = 'film-return-notice';
    document.body.appendChild(filmReturnNotice);
  }
  filmReturnNotice.textContent = 'пожалуйста возвращайте вещи на место';
  filmReturnNotice.classList.add('show');
  if (filmReturnNoticeTimer) clearTimeout(filmReturnNoticeTimer);
  filmReturnNoticeTimer = setTimeout(() => {
    filmReturnNotice?.classList.remove('show');
    filmReturnNoticeTimer = null;
  }, 4200);
}

function playNightmareJumpscareSound() {
  const context = ensureNightmareAudioContext();
  if (!context) return;
  context.resume().catch(() => {});
  const now = context.currentTime;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-22, now);
  compressor.knee.setValueAtTime(16, now);
  compressor.ratio.setValueAtTime(12, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.18, now);

  const master = context.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.82, now + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 1.42);
  master.connect(compressor);
  compressor.connect(context.destination);

  const shaper = context.createWaveShaper();
  const curve = new Float32Array(1024);
  const drive = 34;
  for (let index = 0; index < curve.length; index++) {
    const x = index * 2 / (curve.length - 1) - 1;
    curve[index] = (1 + drive) * x / (1 + drive * Math.abs(x));
  }
  shaper.curve = curve;
  shaper.oversample = '2x';

  const scream = context.createOscillator();
  const screamGain = context.createGain();
  scream.type = 'sawtooth';
  scream.frequency.setValueAtTime(1120, now);
  scream.frequency.exponentialRampToValueAtTime(175, now + 0.72);
  scream.frequency.linearRampToValueAtTime(390, now + 1.18);
  scream.detune.setValueAtTime(-17, now);
  screamGain.gain.setValueAtTime(0.0001, now);
  screamGain.gain.exponentialRampToValueAtTime(0.46, now + 0.025);
  screamGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.28);
  scream.connect(screamGain);
  screamGain.connect(shaper);
  shaper.connect(master);
  scream.start(now);
  scream.stop(now + 1.32);

  const growl = context.createOscillator();
  const growlGain = context.createGain();
  growl.type = 'square';
  growl.frequency.setValueAtTime(185, now);
  growl.frequency.exponentialRampToValueAtTime(62, now + 0.92);
  growl.detune.setValueAtTime(11, now);
  growlGain.gain.setValueAtTime(0.22, now);
  growlGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
  growl.connect(growlGain);
  growlGain.connect(master);
  growl.start(now);
  growl.stop(now + 1.08);

  const impact = context.createOscillator();
  const impactGain = context.createGain();
  impact.type = 'sine';
  impact.frequency.setValueAtTime(72, now);
  impact.frequency.exponentialRampToValueAtTime(29, now + 0.48);
  impactGain.gain.setValueAtTime(0.78, now);
  impactGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
  impact.connect(impactGain);
  impactGain.connect(master);
  impact.start(now);
  impact.stop(now + 0.76);

  const noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 1.12), context.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noiseData.length; index++) {
    noiseData[index] = (Math.random() * 2 - 1) * Math.pow(1 - index / noiseData.length, 1.35);
  }
  const noiseSource = context.createBufferSource();
  const noiseFilter = context.createBiquadFilter();
  const noiseGain = context.createGain();
  noiseSource.buffer = noiseBuffer;
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.setValueAtTime(2600, now);
  noiseFilter.frequency.exponentialRampToValueAtTime(520, now + 0.92);
  noiseFilter.Q.value = 0.72;
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.5, now + 0.018);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.08);
  noiseSource.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(master);
  noiseSource.start(now);
  noiseSource.stop(now + 1.12);

  window.setTimeout(() => {
    [master, compressor, shaper, scream, screamGain, growl, growlGain,
      impact, impactGain, noiseSource, noiseFilter, noiseGain].forEach(node => {
      try { node.disconnect(); } catch (_) {}
    });
  }, 1550);
}
function triggerNightmareJumpscare() {
  if (!nightmareJumpscareElement) return;
  if (nightmareJumpscareTimer) window.clearTimeout(nightmareJumpscareTimer);
  nightmareJumpscareElement.classList.remove('active');
  void nightmareJumpscareElement.offsetWidth;
  nightmareJumpscareElement.classList.add('active');
  playNightmareJumpscareSound();
  nightmareJumpscareTimer = window.setTimeout(() => {
    nightmareJumpscareElement.classList.remove('active');
    nightmareJumpscareTimer = null;
  }, 1450);
}

function finishFilmTheft() {
  if (!heldFilm) {
    beginFilmThiefVanish('released');
    return;
  }
  triggerNightmareJumpscare();
  if (heldFilmGroup && heldFilmGroup.parent === scene && !isMovieDeleted(heldFilm)) {
    heldFilmGroup.visible = true;
  }
  heldFilm = null;
  heldFilmGroup = null;
  heldReelVisual.visible = false;
  filmStatus.classList.remove('show');
  if (isMobile) mobileBtn.textContent = 'VIEW';
  beginFilmThiefVanish('stolen');
  showFilmReturnNotice();
  publishLocalMultiplayerState();
}

function filmThiefHasClearPathTo(target, sampleStep = 0.38) {
  const dx = target.x - filmThiefEye.position.x;
  const dz = target.z - filmThiefEye.position.z;
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / sampleStep));
  for (let index = 1; index < steps; index++) {
    const t = index / steps;
    const x = filmThiefEye.position.x + dx * t;
    const z = filmThiefEye.position.z + dz * t;
    if (checkCollision(x, z, filmThiefEye.position.y + 0.58, 0.58)) return false;
  }
  return true;
}

function updateFilmThiefSight(target, now) {
  if (now < filmThiefState.sightCheckAt) return;
  filmThiefState.sightCheckAt = now + 620;
  const distance = Math.hypot(
    target.x - filmThiefEye.position.x,
    target.z - filmThiefEye.position.z
  );
  const canSee = distance <= 34 && filmThiefHasClearPathTo(target, 1.65);

  if (!filmThiefState.lastPlayerSample) {
    filmThiefState.lastPlayerSample = target.clone();
    filmThiefState.lastPlayerSampleAt = now;
    filmThiefState.playerVelocity = new THREE.Vector3();
  }
  let playerMoving = false;
  if (now - filmThiefState.lastPlayerSampleAt >= 620) {
    const sampleDt = Math.max(0.1, (now - filmThiefState.lastPlayerSampleAt) / 1000);
    const dx = target.x - filmThiefState.lastPlayerSample.x;
    const dz = target.z - filmThiefState.lastPlayerSample.z;
    playerMoving = Math.hypot(dx, dz) > 0.32;
    if (canSee || filmThiefState.mode === 'chasing') {
      if (!filmThiefState.playerVelocity) filmThiefState.playerVelocity = new THREE.Vector3();
      filmThiefState.playerVelocity.set(dx / sampleDt, 0, dz / sampleDt);
      const velocityLength = filmThiefState.playerVelocity.length();
      if (velocityLength > 6) filmThiefState.playerVelocity.multiplyScalar(6 / velocityLength);
    }
    filmThiefState.lastPlayerSample.copy(target);
    filmThiefState.lastPlayerSampleAt = now;
  }

  const isMakingNoise = now < (filmThiefState.playerNoiseUntil || 0);
  const isMovingRecently = playerMoving || now < (filmThiefState.playerMovementUntil || 0);
  const hearingRange = isMakingNoise ? 46 : (isMovingRecently ? 32 : 16);
  const canHear = distance <= hearingRange;

  if (canSee) {
    filmThiefState.lastSeenPosition.copy(target);
    filmThiefState.searchTarget.copy(target);
    if (filmThiefState.mode === 'searching') {
      filmThiefState.mode = 'chasing';
      filmThiefState.searchStartedAt = 0;
      filmThiefState.pathRefreshAt = 0;
      publishLocalMultiplayerState();
    }
    return;
  }

  if (filmThiefState.mode === 'chasing') {
    filmThiefState.mode = 'searching';
    filmThiefState.searchStartedAt = now;
    filmThiefState.searchTarget.copy(filmThiefState.lastSeenPosition);
    filmThiefState.nextSearchAt = now + 1200;
    filmThiefState.pathRefreshAt = 0;
    publishLocalMultiplayerState();
  }

  // Running can be heard from far away. The eye follows an approximate sound
  // position, not the exact player coordinates, until it sees the player again.
  if (canHear && filmThiefState.mode === 'searching' &&
      now - (filmThiefState.lastHeardEstimateAt || 0) >= 4200) {
    // Sound gives a rough direction and a wide uncertainty radius, never a
    // precise position. A stopped, quiet player can genuinely evade the ghost.
    const noise = isMakingNoise ? 15 + Math.random() * 7 : (playerMoving ? 18 : 22);
    const drift = Math.random() * Math.PI * 2;
    const estimate = new THREE.Vector3(
      target.x + Math.cos(drift) * noise,
      target.y,
      target.z + Math.sin(drift) * noise
    );
    if (filmThiefState.searchTarget.distanceTo(estimate) > 3.8) {
      filmThiefState.searchTarget.lerp(estimate, 0.68);
      filmThiefState.lastSeenPosition.copy(filmThiefState.searchTarget);
      filmThiefState.pathRefreshAt = 0;
    }
    filmThiefState.lastHeardAt = now;
    filmThiefState.lastHeardEstimateAt = now;
  }
}

function chooseFilmThiefSearchPoint(now) {
  const elapsed = Math.max(0, now - filmThiefState.searchStartedAt);
  const radius = Math.min(18, 5 + elapsed * 0.0007);
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = radius * (0.45 + Math.random() * 0.55);
    const candidate = new THREE.Vector3(
      filmThiefState.lastSeenPosition.x + Math.cos(angle) * distance,
      filmThiefEye.position.y,
      filmThiefState.lastSeenPosition.z + Math.sin(angle) * distance
    );
    if (checkCollision(candidate.x, candidate.z, candidate.y + 0.58, 0.45)) continue;
    filmThiefState.searchTarget.copy(candidate);
    filmThiefState.pathRefreshAt = 0;
    filmThiefState.nextSearchAt = now + 2200 + Math.random() * 900;
    return;
  }
  filmThiefState.nextSearchAt = now + 900;
}

function updateFilmThief(dt) {
  if (!filmThiefState) return;

  if (filmThiefState.mode === 'vanishing') {
    filmThiefState.elapsed += dt;
    const progress = THREE.MathUtils.clamp(filmThiefState.elapsed / 1.25, 0, 1);
    filmThiefEye.rotation.z += dt * (13 + progress * 25);
    filmThiefEye.rotation.x += dt * (5 + progress * 8);
    filmThiefEye.rotation.y += dt * 4;
    filmThiefEye.position.y += dt * (0.8 + progress * 3.8);
    filmThiefEye.scale.setScalar(filmThiefState.startScale * (1 - progress) * (1 - progress));
    updateNightmareBackupEyes(dt, performance.now());
    if (filmThiefState.elapsed >= 1.25) {
      removeNightmareBackupEyes();
      filmThiefState = null;
      filmThiefEye.visible = false;
      publishLocalMultiplayerState();
    }
    return;
  }

  if (!heldFilm) {
    beginFilmThiefVanish('released');
    return;
  }
  filmThiefState.elapsed += dt;
  const now = performance.now();
  const playerTarget = new THREE.Vector3(
    camera.position.x,
    camera.position.y + 0.06 + Math.sin(filmThiefState.elapsed * 5.5) * 0.12,
    camera.position.z
  );

  updateFilmThiefSight(playerTarget, now);
  if (filmThiefState.mode === 'searching' &&
      filmThiefState.searchStartedAt &&
      !filmThiefState.reinforcementsCalled &&
      now - filmThiefState.searchStartedAt >= 120000) {
    summonNightmareBackupEyes(now);
  }
  if (filmThiefState.mode === 'chasing' &&
      filmThiefEye.position.distanceTo(playerTarget) <= 0.92 &&
      filmThiefHasClearPathTo(playerTarget)) {
    finishFilmTheft();
    return;
  }

  let destination = playerTarget;
  let speed = filmThiefState.reason === 'deleted' ? 4.2 : 3.9;
  if (filmThiefState.mode === 'chasing' && filmThiefState.playerVelocity) {
    // Pac-Man-like interception: aim a little ahead of the visible player's
    // movement vector rather than following their current tile.
    destination = playerTarget.clone().addScaledVector(filmThiefState.playerVelocity, 1.15);
    if (checkCollision(destination.x, destination.z, destination.y + 0.58, 0.48)) {
      destination.copy(playerTarget);
    }
  }
  if (filmThiefState.mode === 'searching') {
    if (now >= filmThiefState.nextSearchAt &&
        Math.hypot(
          filmThiefEye.position.x - filmThiefState.searchTarget.x,
          filmThiefEye.position.z - filmThiefState.searchTarget.z
        ) < 1.25) {
      chooseFilmThiefSearchPoint(now);
    }
    destination = filmThiefState.searchTarget;
    speed = 3.05;
  }

  if (!filmThiefState.pathRefreshAt || now >= filmThiefState.pathRefreshAt) {
    // The eye follows the last known player position while searching instead of
    // receiving live coordinates through walls.
    const route = findWheelchairPath(filmThiefEye.position, destination);
    filmThiefState.path = route || [];
    filmThiefState.pathRefreshAt = now + (isMobile
      ? (filmThiefState.mode === 'searching' ? 3200 : 2400)
      : (filmThiefState.mode === 'searching' ? 1650 : 1250));
  }
  while (filmThiefState.path.length &&
      Math.hypot(
        filmThiefState.path[0].x - filmThiefEye.position.x,
        filmThiefState.path[0].z - filmThiefEye.position.z
      ) < 0.28) {
    filmThiefState.path.shift();
  }
  const pathWaypoint = filmThiefState.path[0];
  const waypoint = pathWaypoint
    ? new THREE.Vector3(pathWaypoint.x, destination.y, pathWaypoint.z)
    : destination;
  moveFilmThiefWithCollision(waypoint, speed, dt);
  filmThiefEye.lookAt(
    filmThiefState.mode === 'searching' ? destination : camera.position
  );
  filmThiefEye.rotation.z = Math.sin(filmThiefState.elapsed * 7) * 0.06;
  filmThiefEye.scale.setScalar(0.97 + Math.sin(filmThiefState.elapsed * 8) * 0.025);
  updateNightmareBackupEyes(dt, now);
}

function takeFilm(movie) {
  if (isMovieDeleted(movie)) {
    hint.textContent = 'ЭТА ПЛЁНКА УЖЕ УДАЛЕНА';
    hint.classList.add('show');
    return;
  }
  if (heldFilm) {
    hint.textContent = `УЖЕ ВЗЯТА ПЛЁНКА «${heldFilm.title}» · Q — ПОЛОЖИТЬ`;
    return;
  }
  stopFilmThief();
  heldFilm = movie;
  const reelMesh = movieReelMeshes.find(mesh => mesh.userData.movieData === movie);
  heldFilmGroup = reelMesh ? reelMesh.parent : null;
  if (heldFilmGroup) heldFilmGroup.visible = false;
  heldReelVisual.visible = true;
  const clipCount = Array.isArray(movie.items) ? movie.items.length : 1;
  filmStatusText.textContent = `ПЛЁНКА: ${movie.title || movie.name || 'БЕЗ НАЗВАНИЯ'} · ${clipCount} ВИДЕО · Q — DROP`;
  filmStatus.classList.add('show');
  hint.textContent = `ПЛЁНКА ВЗЯТА · НАЙДИТЕ ПРОЕКТОР`;
  if (isMobile) mobileBtn.textContent = 'OK';
  publishLocalMultiplayerState();
}

function dropFilm() {
  if (!heldFilm) return;
  const droppedFilmWasDeleted = isMovieDeleted(heldFilm);
  const thiefWasActive = !!filmThiefState;
  heldFilm = null;
  heldReelVisual.visible = false;
  if (heldFilmGroup && !droppedFilmWasDeleted && heldFilmGroup.parent === scene) heldFilmGroup.visible = true;
  heldFilmGroup = null;
  filmStatus.classList.remove('show');
  hint.textContent = 'ПЛЁНКА ПОЛОЖЕНА ОБРАТНО';
  if (isMobile) mobileBtn.textContent = 'VIEW';
  if (thiefWasActive) beginFilmThiefVanish('dropped');
  else stopFilmThief();
  publishLocalMultiplayerState();
}

function getMovieItems(reel) {
  return Array.isArray(reel?.items) && reel.items.length ? reel.items : [reel];
}

function getMovieStableKey(reel) {
  if (!reel) return '';
  const firstItem = getMovieItems(reel)[0] || {};
  const identity = String(reel.id || reel.title || reel.name || '').trim();
  const source = String(firstItem.src || (Array.isArray(firstItem.frames) ? firstItem.frames[0] : '') || '').trim();
  return identity && source ? `${identity}::${source}` : (identity || source);
}

function isMovieDeleted(movie) {
  const key = getMovieStableKey(movie);
  return !!key && !latestMovieKeys.has(key);
}

function showDeletedFilmRejection() {
  if (isProjecting) return;
  if (projectorRejectTimer) clearTimeout(projectorRejectTimer);
  if (projectorRejectTexture) projectorRejectTexture.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#07080b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#8d101b';
  ctx.lineWidth = 8;
  ctx.strokeRect(36, 36, 1208, 648);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff2438';
  ctx.font = 'bold 116px Arial';
  ctx.shadowColor = '#b00018';
  ctx.shadowBlur = 28;
  ctx.fillText('неа :)', 640, 360);
  projectorRejectTexture = new THREE.CanvasTexture(canvas);
  projectorRejectTexture.colorSpace = THREE.SRGBColorSpace;
  projectorRejectTexture.minFilter = THREE.LinearFilter;
  projectorRejectTexture.magFilter = THREE.LinearFilter;
  screenMaterial.map = projectorRejectTexture;
  screenMaterial.color.set(0xffffff);
  screenMaterial.needsUpdate = true;
  cinemaScreen.visible = true;
  hint.textContent = 'ЭТА ПЛЁНКА УЖЕ УДАЛЕНА';
  hint.classList.add('show');

  projectorRejectTimer = setTimeout(() => {
    if (screenMaterial.map === projectorRejectTexture) {
      screenMaterial.map = standbyTexture;
      screenMaterial.color.set(0xffffff);
      screenMaterial.needsUpdate = true;
    }
    if (projectorRejectTexture) projectorRejectTexture.dispose();
    projectorRejectTexture = null;
    projectorRejectTimer = null;
  }, 2800);
}

function findMovieByStableKey(key, title = '') {
  const wanted = String(key || '');
  let found = MOVIES.find(movie => getMovieStableKey(movie) === wanted);
  if (!found && title) {
    const normalTitle = String(title).trim().toLowerCase();
    found = MOVIES.find(movie => movie && String(movie.title || movie.name || '').trim().toLowerCase() === normalTitle);
  }
  return found || null;
}

function getLocalCinemaSyncState() {
  if (!moviePlayback || !moviePlayback.isController) return null;
  const now = performance.now();
  // Player coordinates may be sent several times per second. Cache media time so
  // the shared cinema state is written only on deliberate changes / sync ticks.
  if (moviePlayback.syncStateCache && now - (moviePlayback.syncStateCacheAt || 0) < 1500) {
    return moviePlayback.syncStateCache;
  }
  const currentTime = moviePlayback.video
    ? Number(moviePlayback.video.currentTime) || 0
    : (moviePlayback.gif ? Number(moviePlayback.gif.totalElapsed) / 1000 || 0 : 0);
  moviePlayback.syncStateCache = {
    active: true,
    sessionId: moviePlayback.sessionId,
    ownerId: moviePlayback.ownerId,
    ownerNickname: playerNickname || 'Player',
    movieKey: getMovieStableKey(moviePlayback.movie),
    movieTitle: String(moviePlayback.movie.title || moviePlayback.movie.name || 'БЕЗ НАЗВАНИЯ'),
    itemIndex: moviePlayback.itemIndex || 0,
    type: moviePlayback.type || 'video',
    playing: !!moviePlayback.playing,
    playbackTime: currentTime,
    gifElapsedMs: moviePlayback.gif ? Number(moviePlayback.gif.totalElapsed) || 0 : 0,
    playbackRate: Number(moviePlayback.speed) || 1,
    muted: !!(moviePlayback.video && moviePlayback.video.muted)
  };
  moviePlayback.syncStateCacheAt = now;
  return moviePlayback.syncStateCache;
}

function publishLocalMultiplayerState() {
  if (moviePlayback && moviePlayback.isController) { moviePlayback.syncStateCache = null; moviePlayback.syncStateCacheAt = 0; }
  if (multiplayerSystem && typeof multiplayerSystem.publishLocalState === 'function') {
    multiplayerSystem.publishLocalState();
  }
}

function isMovieController() {
  return !!(moviePlayback && moviePlayback.isController);
}

function applyRemoteMovieState(playback, hardSync = false) {
  if (!playback || !playback.isRemote || !playback.remoteState) return;
  const state = playback.remoteState;
  const playbackRate = Math.max(0.25, Math.min(4, Number(state.playbackRate) || 1));
  playback.speed = playbackRate;
  playback.playing = !!state.playing;
  if (playback.video) {
    const elapsedSinceUpdate = Math.max(0, Number(state.elapsedAtReceiveMs) || 0) +
      Math.max(0, performance.now() - (Number(state.receivedAtPerformance) || performance.now()));
    const targetTime = Math.max(0, (Number(state.playbackTime) || 0) + (state.playing ? elapsedSinceUpdate / 1000 * playbackRate : 0));
    const duration = Number.isFinite(playback.video.duration) ? playback.video.duration : Infinity;
    const safeTarget = Math.min(targetTime, Math.max(0, duration - 0.08));
    if (Number.isFinite(safeTarget) && (hardSync || Math.abs(playback.video.currentTime - safeTarget) > 0.85)) {
      try { playback.video.currentTime = safeTarget; } catch (_) {}
    }
    playback.video.playbackRate = playbackRate;
    // Не переопределяем mute здесь: зритель может включить звук локально кнопкой SOUND.
    if (state.playing && playback.video.paused && !playback.remotePlayPending && performance.now() >= (playback.remotePlayRetryAt || 0)) {
      playback.remotePlayPending = true;
      playback.video.play().then(() => {
        playback.remotePlayPending = false;
        playback.remotePlayRetryAt = 0;
      }).catch(error => {
        playback.remotePlayPending = false;
        playback.remotePlayRetryAt = performance.now() + 3000;
        console.info('Удалённое видео ожидает разрешения браузера:', error);
      });
    } else if (!state.playing && !playback.video.paused) {
      playback.video.pause();
    }
  } else if (playback.gif) {
    const frameElapsed = Math.max(0, Number(state.gifElapsedMs) || (Number(state.playbackTime) || 0) * 1000) +
      (state.playing ? elapsedSinceUpdateForGif(state) * playbackRate : 0);
    seekGifPlayback(playback.gif, frameElapsed);
  }
}

function elapsedSinceUpdateForGif(state) {
  return Math.max(0, Number(state.elapsedAtReceiveMs) || 0) +
    Math.max(0, performance.now() - (Number(state.receivedAtPerformance) || performance.now()));
}

function seekGifPlayback(gif, totalElapsedMs) {
  if (!gif || !gif.images || !gif.images.length) return;
  const durations = gif.durations.map(value => Math.max(20, Number(value) || 100));
  const totalDuration = durations.reduce((sum, value) => sum + value, 0) || 1;
  let cursor = ((totalElapsedMs % totalDuration) + totalDuration) % totalDuration;
  let frame = 0;
  while (frame < durations.length - 1 && cursor >= durations[frame]) {
    cursor -= durations[frame];
    frame++;
  }
  if (frame !== gif.frame) {
    gif.frame = frame;
    drawImageContain(gif.ctx, gif.images[frame], gif.canvas.width, gif.canvas.height);
    if (gif.texture) gif.texture.needsUpdate = true;
  }
  gif.elapsed = cursor;
  gif.totalElapsed = totalElapsedMs;
}

function handleRemotePlayersSnapshot(records) {
  latestCinemaRecords = records;
  syncRemoteFilmThiefEyes(records);
  // A spectator outside the room must not attach to the shared media.
  if (!isLocalPlayerInsideCinema(0)) {
    if (moviePlayback && moviePlayback.isRemote) stopProjection({ fromRemote: true });
    return;
  }
  const remoteOwner = records.find(record => record.id !== multiplayerSystem?.playerId && record.cinema && record.cinema.active);
  remoteCinemaActive = !!remoteOwner;

  // Локальный владелец не должен подменять свою трансляцию входящими снапшотами.
  if (moviePlayback && moviePlayback.isController) return;

  if (!remoteOwner) {
    if (moviePlayback && moviePlayback.isRemote) stopProjection({ fromRemote: true });
    return;
  }

  const syncState = remoteOwner.cinema;
  const reel = findMovieByStableKey(syncState.movieKey, syncState.movieTitle);
  if (!reel) {
    console.warn('Не найдена плёнка для удалённой трансляции:', syncState.movieKey, syncState.movieTitle);
    return;
  }

  const newSession = !moviePlayback || !moviePlayback.isRemote || moviePlayback.sessionId !== syncState.sessionId;
  if (newSession) {
    startProjection(reel, {
      isRemote: true,
      ownerId: remoteOwner.id,
      ownerNickname: remoteOwner.nickname || 'Player',
      sessionId: syncState.sessionId || `${remoteOwner.id}:${syncState.movieKey}`,
      initialState: syncState
    });
    return;
  }

  moviePlayback.remoteState = syncState;
  moviePlayback.ownerNickname = remoteOwner.nickname || syncState.ownerNickname || 'Player';
  if (Number(syncState.itemIndex) !== moviePlayback.itemIndex && !moviePlayback.loading) {
    loadProjectionItem(Number(syncState.itemIndex) || 0);
    return;
  }
  applyRemoteMovieState(moviePlayback, false);
  updateMovieHud(false);
}

function updateMovieHud(publish = true) {
  if (!moviePlayback) return;
  const speed = movieSpeeds[movieSpeedIndex];
  const speedText = `${speed}×`;
  const items = moviePlayback.items || getMovieItems(moviePlayback.movie);
  const reelTitle = moviePlayback.movie.title || moviePlayback.movie.name || 'БЕЗ НАЗВАНИЯ';
  // Не показываем имя отдельного файла: только название катушки и номер фрагмента.
  movieHudTitle.textContent = `${reelTitle} · ${(moviePlayback.itemIndex || 0) + 1}/${items.length}`;
  const soundText = moviePlayback.video && moviePlayback.video.muted ? ' · ЗВУК ВЫКЛ' : '';
  movieHudState.textContent = moviePlayback.loading
    ? `ЗАГРУЗКА · ${speedText}`
    : (moviePlayback.error ? 'НЕ УДАЛОСЬ ЗАГРУЗИТЬ' : `${moviePlayback.playing ? 'ВОСПРОИЗВЕДЕНИЕ' : 'ПАУЗА'} · ${speedText}${soundText}`);
  movieToggleBtn.textContent = moviePlayback.loading ? 'LOADING…' : (moviePlayback.error ? 'RETRY' : (moviePlayback.playing ? 'PAUSE' : (moviePlayback.autoplayBlocked ? 'TAP TO PLAY' : 'PLAY')));
  if (movieSoundBtn) {
    movieSoundBtn.hidden = !moviePlayback.video;
    movieSoundBtn.textContent = moviePlayback.video && moviePlayback.video.paused &&
      ((moviePlayback.isRemote && moviePlayback.remoteState?.playing) || moviePlayback.autoplayBlocked)
      ? 'TAP TO PLAY' : (moviePlayback.video && moviePlayback.video.muted ? 'SOUND ON' : 'SOUND OFF');
  }
  const controller = !!moviePlayback.isController;
  ['moviePrev', 'movieSlower', 'movieToggle', 'movieFaster', 'movieNormal', 'movieNext', 'movieOff'].forEach(id => {
    const button = document.getElementById(id);
    button.hidden = !controller;
  });
  const downloadButton = document.getElementById('movieDownload');
  downloadButton.hidden = !(moviePlayback.type === 'video' && (moviePlayback.sourceUrl || moviePlayback.item?.src));
  document.getElementById('moviePrev').disabled = !controller || items.length < 2 || moviePlayback.loading;
  document.getElementById('movieNext').disabled = !controller || items.length < 2 || moviePlayback.loading;
  const help = document.getElementById('movieHudHelp');
  if (help) help.textContent = controller
    ? 'МЫШЬ — ОСМОТРЕТЬ · КНОПКИ НИЖЕ — НАЖИМАТЬ · LOCK MOUSE — ЗАХВАТ ДЛЯ НЕПРЕРЫВНОГО ОБЗОРА · ESC — ВЕРНУТЬ КУРСОР · OFF — ОСТАНОВИТЬ'
    : `ТРАНСЛЯЦИЯ · УПРАВЛЯЕТ: ${(moviePlayback.ownerNickname || 'ДРУГОЙ ИГРОК').toUpperCase()} · SOUND ON / TAP TO PLAY — ЗВУК И ЗАПУСК НА ЭТОМ УСТРОЙСТВЕ`;
  if (!controller) movieHudState.textContent = `${moviePlayback.playing ? 'ТРАНСЛЯЦИЯ' : 'ПАУЗА'} · ${moviePlayback.ownerNickname || 'ДРУГОЙ ИГРОК'}`;
  if (publish && controller) publishLocalMultiplayerState();
}

function drawImageContain(ctx, image, width, height) {
  ctx.fillStyle = '#050609'; ctx.fillRect(0, 0, width, height);
  const iw = image.naturalWidth || image.videoWidth || image.width || width;
  const ih = image.naturalHeight || image.videoHeight || image.height || height;
  const scale = Math.min(width / iw, height / ih);
  const w = iw * scale, h = ih * scale;
  ctx.drawImage(image, (width - w)/2, (height - h)/2, w, h);
}

function releaseProjectionMedia(playback) {
  if (!playback) return;
  parkMovieVideoElement();
  if (playback.video) {
    playback.video.onended = null;
    playback.video.onerror = null;
    try { playback.video.pause(); } catch (_) {}
    playback.video.removeAttribute('src');
    playback.video.load();
    playback.video.muted = true;
    playback.video = null;
  }
  if (playback.texture && playback.texture !== standbyTexture) {
    playback.texture.dispose();
  }
  if (playback.errorTexture) {
    playback.errorTexture.dispose();
    playback.errorTexture = null;
  }
  playback.texture = null;
  playback.videoCanvas = null;
  playback.videoCtx = null;
  playback.gif = null;
}

function waitForVideoReady(video, requireDecodedFrame, sourceUrl, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let timer = null;
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', checkReady);
      video.removeEventListener('loadeddata', checkReady);
      video.removeEventListener('canplay', checkReady);
      video.removeEventListener('playing', checkReady);
      video.removeEventListener('error', onError);
      if (timer !== null) clearTimeout(timer);
    };
    const checkReady = () => {
      const hasDimensions = video.videoWidth > 0 && video.videoHeight > 0;
      const ready = requireDecodedFrame
        ? video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && hasDimensions
        : video.readyState >= HTMLMediaElement.HAVE_METADATA && hasDimensions;
      if (ready) { cleanup(); resolve(); }
    };
    const onError = () => {
      const err = video.error;
      const code = err ? err.code : 0;
      const details = {
        1: 'загрузка прервана',
        2: 'сетевая ошибка или сервер не отдал файл',
        3: 'браузер не смог декодировать кодек',
        4: 'формат или кодек не поддерживается браузером'
      }[code] || 'неизвестная ошибка';
      cleanup();
      reject(new Error(`Видео недоступно: ${details} (код ${code}). Путь: ${sourceUrl}. Для iPhone/Safari используйте MP4 H.264 + AAC.`));
    };
    video.addEventListener('loadedmetadata', checkReady);
    video.addEventListener('loadeddata', checkReady);
    video.addEventListener('canplay', checkReady);
    video.addEventListener('playing', checkReady);
    video.addEventListener('error', onError);
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Нет ${requireDecodedFrame ? 'декодированного кадра' : 'метаданных'} за ${Math.round(timeoutMs / 1000)} с (readyState ${video.readyState}, networkState ${video.networkState}). Путь: ${sourceUrl}. Проверьте MP4 H.264 и доступность файла.`));
    }, timeoutMs);
    checkReady();
  });
}

async function loadProjectionItem(index) {
  const playback = moviePlayback;
  if (!playback) return;
  const items = playback.items;
  if (!items.length) return;

  const token = ++playback.loadToken;
  screenMaterial.map = standbyTexture;
  screenMaterial.color.set(0xffffff);
  screenMaterial.needsUpdate = true;
  releaseProjectionMedia(playback);

  const itemIndex = (index + items.length) % items.length;
  const item = items[itemIndex];
  playback.itemIndex = itemIndex;
  playback.item = item;
  playback.type = (item.type === 'gif' || (Array.isArray(item.frames) && item.frames.length)) ? 'gif' : 'video';
  playback.playing = false;
  playback.loading = true;
  playback.error = null;
  updateMovieHud();

  try {
    if (playback.type === 'gif') {
      const framePaths = item.frames || [];
      if (!framePaths.length) throw new Error('В каталоге GIF нет кадров. Перезапустите generate_movies.py.');
      const images = await Promise.all(framePaths.map(src => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Не удалось загрузить кадр: ${src}`));
        img.src = src;
      })));
      if (moviePlayback !== playback || playback.loadToken !== token || !isProjecting) return;

      const mediaWidth = images[0].naturalWidth || item.width || 640;
      const mediaHeight = images[0].naturalHeight || item.height || 360;
      fitCinemaScreen(mediaWidth, mediaHeight, true);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, item.width || mediaWidth);
      canvas.height = Math.max(1, item.height || mediaHeight);
      const ctx = canvas.getContext('2d');
      drawImageContain(ctx, images[0], canvas.width, canvas.height);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      screenMaterial.map = texture;
      screenMaterial.color.set(0xffffff);
      screenMaterial.needsUpdate = true;

      playback.texture = texture;
      playback.gif = {
        images,
        durations: item.durations || images.map(() => 100),
        canvas, ctx, texture, frame: 0, elapsed: 0, totalElapsed: 0
      };
      playback.playing = playback.isRemote ? !!playback.remoteState?.playing : true;
      playback.loading = false;
      if (playback.isRemote) applyRemoteMovieState(playback, true);
    } else {
      // На телефоне предпочитаем подготовленный MP4 H.264, если генератор каталога
      // добавил отдельную мобильную копию. Старые movies.json продолжают работать через src.
      const mobileSrc = item.mobileSrc || item.mobile_src || item.mp4Src || item.mp4_src || '';
      const videoSrc = (isMobile && mobileSrc) ? mobileSrc : item.src;
      if (!videoSrc) throw new Error('У видео отсутствует путь src в movies.json.');
      playback.sourceUrl = videoSrc;

      // Reuse a real DOM video element. Safari требует, чтобы playsinline-видео
      // оставалось видимым в пределах экрана даже при использовании как 3D-текстуры.
      const video = projectionVideoElement;
      if (!video) throw new Error('Не найден video-элемент проектора. Обновите index.html.');
      playback.video = video;
      // Показываем локальную кнопку «TAP TO PLAY», если браузер зрителя
      // не разрешит muted autoplay и потребуется явное касание.
      updateMovieHud(false);
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.controls = false;
      video.autoplay = false;
      video.loop = items.length === 1;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('x5-playsinline', '');
      video.preload = 'auto';
      video.volume = 1;
      video.muted = !!playback.isRemote;
      video.disablePictureInPicture = true;
      video.setAttribute('disablepictureinpicture', '');

      video.onended = () => {
        if (!playback.isRemote && moviePlayback === playback && playback.loadToken === token && items.length > 1) {
          loadProjectionItem((playback.itemIndex + 1) % items.length);
        }
      };

      video.src = videoSrc;
      video.load();

      if (isMobile) {
        // The mobile video is a WebGL texture on cinemaScreen, not a DOM overlay.
        if (playback.isRemote) video.muted = true;
        const attemptMobilePlayback = (allowMutedRetry = true) => {
          let playResult;
          try { playResult = video.play(); }
          catch (error) { playResult = Promise.reject(error); }
          Promise.resolve(playResult).then(() => {
            if (moviePlayback !== playback) return;
            playback.autoplayBlocked = false;
            playback.playing = playback.isRemote ? !!playback.remoteState?.playing : true;
            updateMovieHud(false);
          }).catch(error => {
            if (moviePlayback !== playback) return;
            if (allowMutedRetry && !video.muted) {
              video.muted = true;
              attemptMobilePlayback(false);
              return;
            }
            playback.autoplayBlocked = true;
            if (!playback.isRemote) playback.playing = false;
            console.info('Мобильному просмотру нужно нажатие PLAY / TAP TO PLAY:', error);
            updateMovieHud(false);
          });
        };
        await waitForVideoReady(video, false, videoSrc);
        if (moviePlayback !== playback || playback.loadToken !== token || !isProjecting) return;
        fitCinemaScreen(video.videoWidth, video.videoHeight, true);
        attemptMobilePlayback(true);
      } else {
        const playPromise = video.play();
        await Promise.all([playPromise, waitForVideoReady(video, true, videoSrc)]);
      }
      if (moviePlayback !== playback || playback.loadToken !== token || !isProjecting) return;

      if (!isMobile) fitCinemaScreen(video.videoWidth, video.videoHeight, true);

      playback.loading = false;
      video.playbackRate = playback.speed;
      if (isMobile) {
        // Do not attach a GPU video texture until the first decoded frame exists.
        // On some mobile decoders the metadata-ready state still exposes a purple placeholder.
        playback.texture = null;
        playback.videoCanvas = null;
        playback.videoCtx = null;
        screenMaterial.map = standbyTexture;
        screenMaterial.color.set(0xffffff);
        screenMaterial.needsUpdate = true;
        attachMobileVideoTexture(playback);
      } else {
        const maxTextureEdge = 1920;
        const frameScale = Math.min(1, maxTextureEdge / Math.max(video.videoWidth, video.videoHeight));
        const videoCanvas = document.createElement('canvas');
        videoCanvas.width = Math.max(1, Math.round(video.videoWidth * frameScale));
        videoCanvas.height = Math.max(1, Math.round(video.videoHeight * frameScale));
        const videoCtx = videoCanvas.getContext('2d', { alpha: false, desynchronized: true });
        if (!videoCtx) throw new Error('Браузер не смог создать canvas для видеокадров.');
        drawImageContain(videoCtx, video, videoCanvas.width, videoCanvas.height);
        const texture = new THREE.CanvasTexture(videoCanvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        playback.texture = texture;
        playback.videoCanvas = videoCanvas;
        playback.videoCtx = videoCtx;
        playback.lastVideoTime = video.currentTime;
        screenMaterial.map = texture;
        screenMaterial.color.set(0xffffff);
        screenMaterial.needsUpdate = true;
      }
      if (playback.isRemote) {
        playback.playing = !!playback.remoteState?.playing;
        applyRemoteMovieState(playback, true);
      } else {
        playback.playing = !video.paused;
      }
    }
    updateMovieHud();
  } catch (error) {
    if (moviePlayback !== playback || playback.loadToken !== token) return;
    console.error('Ошибка запуска элемента киноплёнки:', error);
    playback.playing = false;
    playback.loading = false;
    playback.error = error;
    releaseProjectionMedia(playback);
    fitCinemaScreen(16, 9, false);
    playback.errorTexture = makeMovieErrorTexture(error);
    screenMaterial.map = playback.errorTexture;
    screenMaterial.color.set(0xffffff);
    screenMaterial.needsUpdate = true;
    movieHudState.textContent = `ОШИБКА · ${error.message}`;
    movieToggleBtn.textContent = 'RETRY';
    document.getElementById('moviePrev').disabled = items.length < 2;
    document.getElementById('movieNext').disabled = items.length < 2;
  }
}

function startProjection(reel, options = {}) {
  if (!reel) return;
  const isRemote = !!options.isRemote;
  if (!isRemote && isMovieDeleted(reel)) {
    showDeletedFilmRejection();
    return;
  }
  if (!isRemote && remoteCinemaActive) {
    hint.textContent = 'ПРОЕКТОР УЖЕ ИСПОЛЬЗУЕТ ДРУГОЙ ИГРОК';
    hint.classList.add('show');
    return;
  }
  if (!isRemote) {
    stopFilmThief();
    heldFilm = null;
    heldReelVisual.visible = false;
    publishLocalMultiplayerState();
  }
  loadedFilmGroup = heldFilmGroup;
  heldFilmGroup = null;
  filmStatus.classList.remove('show');
  if (locked) document.exitPointerLock();

  const items = getMovieItems(reel);
  if (!items.length) return;
  isProjecting = true;
  projectorBeam.visible = true;
  projectorGlow.intensity = 0;
  moviePlayback = {
    movie: reel, items, item: null, itemIndex: 0,
    type: 'video', playing: false, loading: true, speed: 1,
    gif: null, video: null, texture: null, loadToken: 0, error: null,
    isRemote,
    isController: !isRemote,
    ownerId: isRemote ? options.ownerId : (multiplayerSystem?.playerId || ''),
    ownerNickname: isRemote ? (options.ownerNickname || 'Player') : (playerNickname || 'Player'),
    sessionId: options.sessionId || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    remoteState: options.initialState || null,
    sourceUrl: ''
  };
  movieSpeedIndex = 3;
  // Игрок остаётся на точной позиции: камера здесь не перемещается и не разворачивается.
  hint.classList.remove('show');
  if (isMobile) mobileBtn.classList.remove('active');
  updateMovieHud(false);
  syncMovieHudVisibility();
  loadProjectionItem(isRemote ? (Number(options.initialState?.itemIndex) || 0) : 0);
  if (!isRemote) publishLocalMultiplayerState();
}
function switchPlaylistItem(direction) {
  if (!moviePlayback || !moviePlayback.isController || moviePlayback.loading) return;
  const count = moviePlayback.items.length;
  if (count < 2) return;
  loadProjectionItem(moviePlayback.itemIndex + direction);
}

function stopProjection(options = {}) {
  const wasController = !!(moviePlayback && moviePlayback.isController);
  if (moviePlayback && moviePlayback.isRemote && !options.fromRemote) return;
  if (moviePlayback) {
    moviePlayback.loadToken++;
    releaseProjectionMedia(moviePlayback);
  }
  moviePlayback = null;
  isProjecting = false;
  if (loadedFilmGroup) loadedFilmGroup.visible = true;
  loadedFilmGroup = null;
  projectorBeam.visible = false;
  projectorGlow.intensity = 0;
  fitCinemaScreen(16, 9, false);
  parkMovieVideoElement();
  movieHud.classList.remove('show');
  document.body.classList.remove('movie-projecting');
  screenMaterial.map = standbyTexture;
  screenMaterial.color.set(0xffffff);
  screenMaterial.needsUpdate = true;
  if (wasController && !options.fromRemote) publishLocalMultiplayerState();
}

function toggleMoviePlayback() {
  if (!moviePlayback || !moviePlayback.isController || moviePlayback.loading) return;
  if (moviePlayback.error) {
    loadProjectionItem(moviePlayback.itemIndex || 0);
    return;
  }
  if (moviePlayback.type === 'video' && moviePlayback.video) {
    if (moviePlayback.video.paused) {
      // A direct tap on PLAY is also an opportunity to restore audio on mobile.
      if (isMobile) moviePlayback.video.muted = false;
      moviePlayback.video.play().then(() => {
        if (moviePlayback) { moviePlayback.playing = true; updateMovieHud(); }
      }).catch(err => {
        if (moviePlayback && isMobile && err && err.name === 'NotAllowedError') {
          moviePlayback.video.muted = true;
          moviePlayback.video.play().then(() => {
            moviePlayback.playing = true;
            updateMovieHud();
          }).catch(secondErr => { movieHudState.textContent = `ОШИБКА · ${secondErr.message}`; });
        } else {
          movieHudState.textContent = `ОШИБКА · ${err.message}`;
        }
      });
      return;
    }
    moviePlayback.video.pause();
  }
  moviePlayback.playing = !moviePlayback.playing;
  updateMovieHud();
}

function toggleMovieSound() {
  if (!moviePlayback || !moviePlayback.video) return;
  const playback = moviePlayback;
  const video = playback.video;
  const remoteNeedsUserStart = playback.isRemote && video.paused && !!playback.remoteState?.playing;
  if (remoteNeedsUserStart) {
    // Явное нажатие TAP TO PLAY — пользовательский жест для iOS/Android.
    // Сначала запускаем без звука (autoplay policy), звук можно включить отдельно.
    video.muted = true;
    video.play().then(() => {
      if (moviePlayback === playback) {
        playback.autoplayBlocked = false;
        playback.playing = true;
        movieSoundBtn.textContent = 'SOUND ON';
        updateMovieHud(false);
      }
    }).catch(error => {
      movieHudState.textContent = `НЕ УДАЛОСЬ ЗАПУСТИТЬ · ${error.message}`;
      updateMovieHud(false);
    });
    return;
  }
  video.muted = !video.muted;
  const shouldResume = !video.muted && video.paused &&
    (playback.isController || !!playback.remoteState?.playing);
  if (shouldResume) {
    video.play().then(() => {
      if (moviePlayback === playback) {
        if (playback.isController) playback.playing = true;
        updateMovieHud(!playback.isRemote);
      }
    }).catch(error => {
      video.muted = true;
      movieHudState.textContent = `ЗВУК НЕ ВКЛЮЧИЛСЯ · ${error.message}`;
      updateMovieHud(!playback.isRemote);
    });
  } else {
    // У зрителя это только локальная громкость, не команда общему плееру.
    updateMovieHud(!playback.isRemote);
  }
}

function changeMovieSpeed(direction) {
  if (!moviePlayback || !moviePlayback.isController || moviePlayback.loading) return;
  movieSpeedIndex = Math.max(0, Math.min(movieSpeeds.length - 1, movieSpeedIndex + direction));
  moviePlayback.speed = movieSpeeds[movieSpeedIndex];
  if (moviePlayback.video) moviePlayback.video.playbackRate = moviePlayback.speed;
  updateMovieHud();
}

function setMovieNormalSpeed() {
  if (!moviePlayback || !moviePlayback.isController || moviePlayback.loading) return;
  movieSpeedIndex = 3;
  moviePlayback.speed = 1;
  if (moviePlayback.video) moviePlayback.video.playbackRate = 1;
  updateMovieHud();
}

document.getElementById('moviePrev').addEventListener('click', () => switchPlaylistItem(-1));
document.getElementById('movieNext').addEventListener('click', () => switchPlaylistItem(1));
document.getElementById('movieSlower').addEventListener('click', () => changeMovieSpeed(-1));
document.getElementById('movieFaster').addEventListener('click', () => changeMovieSpeed(1));
document.getElementById('movieToggle').addEventListener('click', toggleMoviePlayback);
document.getElementById('movieSound').addEventListener('click', toggleMovieSound);
document.getElementById('movieNormal').addEventListener('click', setMovieNormalSpeed);
document.getElementById('movieOff').addEventListener('click', stopProjection);

document.getElementById('movieDownload').addEventListener('click', () => {
  if (!moviePlayback || moviePlayback.type !== 'video') return;
  const source = moviePlayback.sourceUrl || moviePlayback.item?.src;
  if (!source) return;
  const cleanPath = String(source).split('?')[0];
  let fileName = cleanPath.split('/').pop() || 'gallery-video.mp4';
  try { fileName = decodeURIComponent(fileName); } catch (_) {}
  const link = document.createElement('a');
  link.href = source;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
});

document.getElementById('dropFilmButton').addEventListener('click', dropFilm);

function attachMobileVideoTexture(playback) {
  if (!isMobile || !playback || moviePlayback !== playback ||
      playback.type !== 'video' || playback.texture || !playback.video) return false;
  const video = playback.video;
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth <= 0 || video.videoHeight <= 0) return false;

  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  playback.texture = texture;
  screenMaterial.map = texture;
  screenMaterial.color.setRGB(1.12, 1.12, 1.12);
  screenMaterial.needsUpdate = true;
  return true;
}

function updateMoviePlayback(dt) {
  if (!isProjecting || !moviePlayback) return;
  if (moviePlayback.isRemote) applyRemoteMovieState(moviePlayback, false);
  if (moviePlayback.isController && performance.now() - (moviePlayback.lastBroadcastAt || 0) >= 1500) {
    moviePlayback.lastBroadcastAt = performance.now();
    publishLocalMultiplayerState();
  }

  if (moviePlayback.type === 'video') {
    if (isMobile && !moviePlayback.texture) {
      attachMobileVideoTexture(moviePlayback);
    }
    // Desktop CanvasTexture is updated manually when a new video frame appears.
    if (!isMobile && moviePlayback.video && moviePlayback.videoCanvas && moviePlayback.videoCtx) {
      const video = moviePlayback.video;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.currentTime !== moviePlayback.lastVideoTime) {
        try {
          drawImageContain(moviePlayback.videoCtx, video, moviePlayback.videoCanvas.width, moviePlayback.videoCanvas.height);
          moviePlayback.texture.needsUpdate = true;
          moviePlayback.lastVideoTime = video.currentTime;
        } catch (error) {
          console.warn('Не удалось обновить кадр проектора:', error);
        }
      }
    }
    return;
  }

  if (!moviePlayback.playing) return;
  if (moviePlayback.type !== 'gif' || !moviePlayback.gif) return;
  const gif = moviePlayback.gif;
  const deltaMs = dt * 1000 * moviePlayback.speed;
  gif.elapsed += deltaMs;
  gif.totalElapsed = (Number(gif.totalElapsed) || 0) + deltaMs;
  let safety = 0;
  while (safety++ < 100) {
    const duration = Math.max(20, Number(gif.durations[gif.frame] || 100));
    if (gif.elapsed < duration) break;
    gif.elapsed -= duration;
    gif.frame = (gif.frame + 1) % gif.images.length;
    drawImageContain(gif.ctx, gif.images[gif.frame], gif.canvas.width, gif.canvas.height);
    // Важно: texture должна храниться внутри gif-состояния — иначе первый
    // переход на следующий кадр бросает TypeError и анимация останавливается.
    if (gif.texture) gif.texture.needsUpdate = true;
  }
}

function checkHover() {
  raycaster.setFromCamera(center, camera);
  const nearbyInteractables = getNearbyInteractables(camera.position.x, camera.position.z);
  const hits = nearbyInteractables.length
    ? raycaster.intersectObjects(nearbyInteractables, false)
    : [];
  let nextTarget = null;
  let message = '';
  if (hits.length > 0 && hits[0].distance < 5) {
    const object = hits[0].object;
    const data = object.userData;
    if (data.kind === 'painting') {
      nextTarget = object;
      message = `[ ${data.paintingData.artist} ] — E / TAP TO VIEW`;
    } else if (data.kind === 'filmReel') {
      const clipCount = Array.isArray(data.movieData.items) ? data.movieData.items.length : 1;
      nextTarget = object;
      message = heldFilm ? 'СНАЧАЛА ПОЛОЖИТЕ ТЕКУЩУЮ ПЛЁНКУ · Q' : `E / TAP — ВЗЯТЬ «${data.movieData.title || 'БЕЗ НАЗВАНИЯ'}» · ${clipCount} ВИДЕО`;
    } else if (data.kind === 'projector') {
      nextTarget = object;
      message = heldFilm
        ? (isMovieDeleted(heldFilm) ? 'ПЛЁНКА УДАЛЕНА · ПРОЕКТОР НЕ ПРИМЕТ ЕЁ' : `E / TAP — УСТАНОВИТЬ «${heldFilm.title || 'ПЛЁНКУ'}» И НАЧАТЬ ПРОСМОТР`)
        : 'ПОДОЙДИТЕ К СТЕЛЛАЖУ И ВОЗЬМИТЕ ПЛЁНКУ';
    }
  }
  if (nextTarget) {
    currentHover = nextTarget;
    hint.textContent = message;
    hint.classList.add('show');
    if (isMobile) mobileBtn.classList.add('active');
  } else {
    currentHover = null;
    hint.classList.remove('show');
    if (isMobile) mobileBtn.classList.remove('active');
  }
}

function tryInteract() {
  if (!currentHover || isProjecting) return;
  const data = currentHover.userData;
  if (data.kind === 'painting') openPainting(data.paintingData);
  else if (data.kind === 'filmReel') takeFilm(data.movieData);
  else if (data.kind === 'projector') {
    if (heldFilm && isMovieDeleted(heldFilm)) showDeletedFilmRejection();
    else if (heldFilm) startProjection(heldFilm);
    else {
      hint.textContent = 'СНАЧАЛА ВОЗЬМИТЕ ПЛЁНКУ СО СТЕЛЛАЖА';
      hint.classList.add('show');
    }
  }
}

/* =========================================================
   МОДАЛКА
   ========================================================= */
const modal = document.getElementById('modal');
const modalImg = document.getElementById('modalImg');
const modalTitle = document.getElementById('modalTitle');
const downloadBtn = document.getElementById('downloadBtn');
const closeBtn = document.getElementById('closeBtn');
let currentModalData = null;

function openPainting(data) {
  currentModalData = data;
  modalImg.src = data.src;
  modalTitle.textContent = data.artist;
  modal.classList.add('show');
  if (locked) document.exitPointerLock();
}
function closeModal() { modal.classList.remove('show'); currentModalData = null; }

closeBtn.addEventListener('click', closeModal);
downloadBtn.addEventListener('click', () => {
  if (!currentModalData) return;
  const a = document.createElement('a');
  a.href = currentModalData.src;
  a.download = `${currentModalData.artist}_${currentModalData.file}`;
  document.body.appendChild(a); a.click(); a.remove();
});
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

/* =========================================================
   КОЛЛИЗИИ
   ========================================================= */
const PLAYER_RADIUS = 0.35;
const PLAYER_HEIGHT = 1.7;

function checkCollision(x, z, y, radius = PLAYER_RADIUS, includeNightmareMaze = true) {
  const staticMinCellX = Math.floor((x - radius) / STATIC_COLLISION_CELL_SIZE);
  const staticMaxCellX = Math.floor((x + radius) / STATIC_COLLISION_CELL_SIZE);
  const staticMinCellZ = Math.floor((z - radius) / STATIC_COLLISION_CELL_SIZE);
  const staticMaxCellZ = Math.floor((z + radius) / STATIC_COLLISION_CELL_SIZE);
  for (let cellZ = staticMinCellZ; cellZ <= staticMaxCellZ; cellZ++) {
    for (let cellX = staticMinCellX; cellX <= staticMaxCellX; cellX++) {
      const bucket = staticColliderGrid.get(`${cellX},${cellZ}`);
      if (!bucket) continue;
      for (const c of bucket) {
        if (x + radius > c.minX && x - radius < c.maxX &&
            z + radius > c.minZ && z - radius < c.maxZ &&
            y > c.minY && y - PLAYER_HEIGHT < c.maxY) return true;
      }
    }
  }

  if (includeNightmareMaze) {
    const mazeMinX = Math.floor((x - radius) / NIGHTMARE_COLLISION_CELL_SIZE);
    const mazeMaxX = Math.floor((x + radius) / NIGHTMARE_COLLISION_CELL_SIZE);
    const mazeMinZ = Math.floor((z - radius) / NIGHTMARE_COLLISION_CELL_SIZE);
    const mazeMaxZ = Math.floor((z + radius) / NIGHTMARE_COLLISION_CELL_SIZE);
    for (let cellZ = mazeMinZ; cellZ <= mazeMaxZ; cellZ++) {
      for (let cellX = mazeMinX; cellX <= mazeMaxX; cellX++) {
        const bucket = nightmareMazeCollisionGrid.get(`${cellX},${cellZ}`);
        if (!bucket) continue;
        for (const c of bucket) {
          if (c.enabled === false) continue;
          if (x + radius > c.minX && x - radius < c.maxX &&
              z + radius > c.minZ && z - radius < c.maxZ &&
              y > c.minY && y - PLAYER_HEIGHT < c.maxY) return true;
        }
      }
    }
  }

  // Картины проверяются только в соседних пространственных ячейках, а не все сразу.
  const cx = Math.floor(x / COLLISION_GRID_CELL_SIZE);
  const cz = Math.floor(z / COLLISION_GRID_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const bucket = paintingCollisionGrid.get(`${cx + dx},${cz + dz}`);
      if (!bucket) continue;
      for (const c of bucket) {
        if (x + radius > c.minX && x - radius < c.maxX &&
            z + radius > c.minZ && z - radius < c.maxZ &&
            y > c.minY && y - PLAYER_HEIGHT < c.maxY) return true;
      }
    }
  }
  return false;
}

/* =========================================================
   ДВИЖЕНИЕ (с бегом на Shift)
   ========================================================= */
function updateMovement(dt) {
  if (isRidingWheelchair) {
    updateWheelchairRiderCamera();
    updateNightmareStamina(dt, false, false);
    return;
  }
  if (isSitting) {
    if (sittingAnchor) camera.position.copy(sittingAnchor);
    updateNightmareStamina(dt, false, false);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    return;
  }

  let inputX = 0, inputZ = 0, inputY = 0;

  if (isMobile) {
    inputX = mobile.moveX; inputZ = mobile.moveY;
  } else {
    if (keys['KeyW'] || keys['ArrowUp'])    inputZ -= 1;
    if (keys['KeyS'] || keys['ArrowDown'])  inputZ += 1;
    if (keys['KeyA'] || keys['ArrowLeft'])  inputX -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) inputX += 1;
    const len = Math.hypot(inputX, inputZ);
    if (len > 1) { inputX /= len; inputZ /= len; }
    if (flyMode) {
      if (keys['Space']) inputY += 1;
      if (keys['ControlLeft'] || keys['ControlRight']) inputY -= 1;
    }
  }

  // Shift ускоряет как ходьбу, так и полёт. Снижение в полёте назначено на Control.
  const isRunning = isMobile ? mobile.runToggle : (keys['ShiftLeft'] || keys['ShiftRight']);
  const isMoving = Math.hypot(inputX, inputZ) > 0.05 || Math.abs(inputY) > 0.05;
  const canRun = updateNightmareStamina(dt, isMoving, isRunning);
  if (nightmareModeActive && filmThiefState && filmThiefState.mode !== 'vanishing' && isMoving) {
    const now = performance.now();
    filmThiefState.playerMovementUntil = now + 950;
    if (isRunning && canRun) filmThiefState.playerNoiseUntil = now + 2600;
  }
  const runMultiplier = isRunning && (!nightmareModeActive || canRun) ? 2.0 : 1.0;
  
  const baseSpeed = flyMode ? 10 : (isSitting ? 2.5 : 4.5);
  const speed = baseSpeed * runMultiplier;

  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const vx = (sinYaw * inputZ + cosYaw * inputX) * speed;
  const vz = (cosYaw * inputZ - sinYaw * inputX) * speed;
  const vy = inputY * baseSpeed;

  const newX = camera.position.x + vx * dt;
  const newZ = camera.position.z + vz * dt;
  const newY = camera.position.y + vy * dt;

  if (flyMode) {
    camera.position.x = newX;
    camera.position.z = newZ;
    // Flight has no lower altitude limit: Control can take the player below the floor.
    camera.position.y = newY;
  } else {
    if (!checkCollision(newX, camera.position.z, camera.position.y)) camera.position.x = newX;
    if (!checkCollision(camera.position.x, newZ, camera.position.y)) camera.position.z = newZ;
    camera.position.y += (targetY - camera.position.y) * 0.1;
  }

  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

/* =========================================================
   ИГРОКИ — ЦВЕТНЫЕ LOW-POLY STICKMEN + REALTIME
   Для онлайн-режима заполните MULTIPLAYER_CONFIG ниже.
   ========================================================= */
/* =========================================================
   МУЛЬТИПЛЕЕР — Firebase вынесен в js/multiplayer.js
   ========================================================= */
let playerNickname = '';
const multiplayerSystem = createMultiplayerSystem({
  scene,
  isMobile,
  getPlayerNickname: () => playerNickname,
  getGameStarted: () => gameStarted,
  getLocalState: () => ({
    x: camera.position.x,
    y: Math.max(0, camera.position.y - 1.7),
    z: camera.position.z,
    yaw,
    pitch,
    wheelchairYaw: isRidingWheelchair ? chair.rotation.y : null,
    heldFilm: heldFilm ? { active: true, title: String(heldFilm.title || heldFilm.name || 'ПЛЁНКА'), key: getMovieStableKey(heldFilm) } : null,
    filmThief: filmThiefState ? {
      active: true,
      mode: filmThiefState.mode || 'chasing',
      reason: filmThiefState.reason || 'leaving',
      x: filmThiefEye.position.x,
      y: filmThiefEye.position.y,
      z: filmThiefEye.position.z,
      backupEyes: nightmareBackupEyes.map(helper => ({
        x: helper.eye.position.x,
        y: helper.eye.position.y,
        z: helper.eye.position.z,
        mode: helper.mode || 'chasing'
      }))
    } : null,
    nightmare: !!(filmThiefState && filmThiefState.mode !== 'vanishing'),
    cinema: getLocalCinemaSyncState(),
    running: !!(!isSitting && !flyMode && (!nightmareModeActive || nightmareStamina > 0.001) && (isMobile ? mobile.runToggle : (keys['ShiftLeft'] || keys['ShiftRight'])) && (Math.abs(mobile.moveX || 0) + Math.abs(mobile.moveY || 0) > 0.05 || !!keys['KeyW'] || !!keys['KeyA'] || !!keys['KeyS'] || !!keys['KeyD'] || !!keys['ArrowUp'] || !!keys['ArrowDown'] || !!keys['ArrowLeft'] || !!keys['ArrowRight'])),
    sitting: !!isSitting,
    benchIndex: isRidingWheelchair ? -2 : (isSitting && sittingBench ? benchPositions.indexOf(sittingBench) : -1),
    seatIndex: isRidingWheelchair ? 0 : (isSitting && sittingBench ? (sittingSeatIndex ?? 0) : -1)
  }),
  onRemotePlayersSnapshot: handleRemotePlayersSnapshot,
  worldBounds: {
    minX: -BUILDING_W / 2 - 5,
    maxX: CINEMA_X_MAX + 5,
    minZ: -BUILDING_D / 2 - 5,
    maxZ: BUILDING_D / 2 + 5,
    maxY: ROOM_H + 4
  }
});
const { remotePlayers, connectMultiplayer, tickMultiplayer, cleanupMultiplayerConnection } = multiplayerSystem;

/* =========================================================
   СТАРТ
   ========================================================= */
let gameStarted = false;
const startScreen = document.getElementById('start');

// Повторная попытка запуска радио при следующем действии пользователя,
// если браузер отклонил первоначальное воспроизведение live-потока.
addEventListener('pointerdown', () => {
  if (gameStarted && !galleryRadioStarted) startGalleryRadio();
  if (gameStarted) ensureNightmareAudioContext();
}, { passive: true });

if (typeof window.__galleryMarkReady === 'function') window.__galleryMarkReady();
setTimeout(() => { loadingEl.style.display = 'none'; }, 500);

const nicknameForm = document.getElementById('nicknameForm');
const nicknameInput = document.getElementById('nicknameInput');
const enterGameButton = document.getElementById('enterGameButton');
const savedNickname = (() => {
  try { return localStorage.getItem('gallery_player_nickname') || ''; }
  catch (_) { return ''; }
})();
if (savedNickname) nicknameInput.value = savedNickname.slice(0, 20);

nicknameForm.addEventListener('submit', event => {
  event.preventDefault();
  const cleanedNickname = String(nicknameInput.value || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!cleanedNickname) {
    nicknameInput.setCustomValidity('Введите ник, чтобы войти в галерею.');
    nicknameInput.reportValidity();
    nicknameInput.focus();
    return;
  }
  nicknameInput.setCustomValidity('');
  playerNickname = cleanedNickname;
  try { localStorage.setItem('gallery_player_nickname', playerNickname); }
  catch (error) { console.info('Браузер не разрешил сохранить ник:', error); }

  if (isMobile) enterMobileFullscreen();
  startScreen.style.display = 'none';
  gameStarted = true;
  startGalleryRadio();
  ensureNightmareAudioContext();
  void connectMultiplayer();
  if (!isMobile) renderer.domElement.requestPointerLock();
});

nicknameInput.addEventListener('input', () => nicknameInput.setCustomValidity(''));

function resizeGalleryRenderer() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
addEventListener('resize', resizeGalleryRenderer);
addEventListener('orientationchange', () => setTimeout(resizeGalleryRenderer, 120));
document.addEventListener('fullscreenchange', () => setTimeout(resizeGalleryRenderer, 80));

const clock = new THREE.Clock();
let minimapTimer = 0;
const INTERACTION_CHECK_INTERVAL = 0.12; // проверяем наведение около 8 раз/сек вместо каждого кадра
let interactionCheckAccumulator = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  updateMobileRenderQuality(dt);
  if (gameStarted && !modal.classList.contains('show')) {
    updateWheelchairAI(dt);
    updateMovement(dt);
    interactionCheckAccumulator += dt;
    if (interactionCheckAccumulator >= INTERACTION_CHECK_INTERVAL) {
      interactionCheckAccumulator %= INTERACTION_CHECK_INTERVAL;
      if (!isProjecting) {
        checkHover();
        checkNearBench();
      }
    }
  } else {
    interactionCheckAccumulator = 0;
  }
  builders.update(dt);
  tickMultiplayer(dt);
  syncRemoteWheelchair();
  syncCinemaPresence();
  updateMoviePlayback(dt);
  updateFilmThief(dt);
  updateRemoteFilmThiefEyes(dt);
  updateEyeBar(dt);
  updateNightmareMode();
  syncMovieHudVisibility();
  updateMovieVideoOverlay();
  updateScreenReveal();
  updateGalleryRadio(dt);
  renderer.render(scene, camera);
  minimapTimer += dt;
  if (minimapTimer >= 0.2) {
    drawMinimap();
    minimapTimer = 0;
  }
}
animate();

console.log(`Галерея: ${artists.length} художников, ${paintings.length} работ`);
console.log(`Здание: ${BUILDING_W}x${BUILDING_D}`);
console.log(`Лавочек: ${benchPositions.length}`);
console.log(`Кинозал: ${MOVIES.length} плёнок, ${CINEMA_W.toFixed(1)}×${CINEMA_D.toFixed(1)}м`);

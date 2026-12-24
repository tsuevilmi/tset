/** Рисование мини-карты галереи. Геометрия передаётся из основной сцены. */
export function createMinimap({
  canvas, buildingWidth, buildingDepth, buildingCenterX,
  halls, walls, columns, benches, camera, getYaw, isInsideSecretRoom,
  isInsideEyeBar = () => false,
  getRemotePlayers = () => new Map(), getLocalPlayerColor = () => '#c4473e',
  getFilmThiefMarkers = () => []
}) {
  const ctx = canvas.getContext('2d');
  const size = 178;

  return function drawMinimap() {
    const scale = (size - 16) / Math.max(buildingWidth, buildingDepth);
    const cx = size / 2 - buildingCenterX * scale;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#f4f1eb';
    ctx.fillRect(0, 0, size, size);

    halls.forEach((hall) => {
      const x = cx + hall.x * scale;
      const y = cy + hall.z * scale;
      const w = Math.max(hall.w * scale, 2);
      const h = Math.max(hall.d * scale, 2);
      ctx.fillStyle = hall.color || '#8a9a9b';
      ctx.globalAlpha = 0.24;
      ctx.fillRect(x - w/2, y - h/2, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = hall.color || '#71818a';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - w/2, y - h/2, w, h);
    });

    ctx.fillStyle = '#827e76';
    walls.forEach(wall => {
      if (wall.enabled === false) return;
      const x = cx + wall.x * scale;
      const y = cy + wall.z * scale;
      const w = Math.max(wall.w * scale, 1.2);
      const h = Math.max(wall.d * scale, 1.2);
      ctx.fillRect(x - w/2, y - h/2, w, h);
    });

    ctx.fillStyle = '#aaa49a';
    columns.forEach(col => {
      const x = cx + col.x * scale;
      const y = cy + col.z * scale;
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    });

    ctx.fillStyle = '#82634d';
    benches.forEach(bench => {
      const x = cx + bench.x * scale;
      const y = cy + bench.z * scale;
      ctx.fillRect(x - 2, y - 1.5, 4, 3);
    });

    // Компас: север соответствует отрицательному направлению Z.
    ctx.fillStyle = '#514d47';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('N', size - 13, 13);
    ctx.beginPath();
    ctx.moveTo(size - 13, 17);
    ctx.lineTo(size - 17, 24);
    ctx.lineTo(size - 9, 24);
    ctx.closePath();
    ctx.fill();

    // Игроки отмечаются простыми цветными кругами. Любой игрок в потайной
    // комнате полностью скрыт от карты — как локальный, так и удалённый.
    const drawPlayerDot = (x, z, color, radius = 3.6) => {
      if (isInsideSecretRoom(x, z) || isInsideEyeBar(x, z)) return;
      const px = cx + x * scale;
      const py = cy + z * scale;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? color : '#c4473e';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(30,28,25,0.78)';
      ctx.stroke();
    };

    for (const avatar of getRemotePlayers()?.values?.() || []) {
      const position = avatar.targetPosition || avatar.root?.position;
      if (position) drawPlayerDot(position.x, position.z, avatar.color, 3.2);
    }
    // The local player is a navigation arrow, pointing along the camera heading.
    if (!isInsideSecretRoom(camera.position.x, camera.position.z) &&
        !isInsideEyeBar(camera.position.x, camera.position.z)) {
      const px = cx + camera.position.x * scale;
      const py = cy + camera.position.z * scale;
      const color = getLocalPlayerColor();
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-getYaw());
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5.2, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-5.2, 5);
      ctx.closePath();
      ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? color : '#c4473e';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(30,28,25,0.9)';
      ctx.stroke();
      ctx.restore();
    }

    // A red eye marker reveals active pursuers to every player on the minimap.
    for (const marker of getFilmThiefMarkers() || []) {
      if (!marker || !Number.isFinite(marker.x) || !Number.isFinite(marker.z)) continue;
      if (isInsideSecretRoom(marker.x, marker.z) || isInsideEyeBar(marker.x, marker.z)) continue;
      const px = cx + marker.x * scale;
      const py = cy + marker.z * scale;
      ctx.save();
      ctx.translate(px, py);
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = '#850014';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#240007';
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.6, 2.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0f1';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
      ctx.fillStyle = '#e0002a';
      ctx.fill();
      ctx.restore();
    }
  };
}

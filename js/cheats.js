// Browser-console helpers for local gallery debugging.
export function installCheats({ setFlyMode, setFloorVisible, setCeilingVisible }) {
  if (typeof setFlyMode !== 'function') {
    throw new TypeError('installCheats requires a setFlyMode function.');
  }
  if (typeof setFloorVisible !== 'function' || typeof setCeilingVisible !== 'function') {
    throw new TypeError('installCheats requires floor and ceiling visibility handlers.');
  }

  function normalizeBoolean(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    throw new TypeError('Use true or false. Example: fly(true)');
  }

  function fly(value) {
    const enabled = normalizeBoolean(value);
    const currentState = setFlyMode(enabled);
    console.info(\`[Gallery] Fly mode: \${currentState ? 'ON' : 'OFF'}\`);
    return currentState;
  }

  function galleryFloor(value) {
    const visible = normalizeBoolean(value);
    const currentState = setFloorVisible(visible);
    console.info(\`[Gallery] Floor: \${currentState ? 'VISIBLE' : 'HIDDEN'} (local only)\`);
    return currentState;
  }

  function galleryCeiling(value) {
    const visible = normalizeBoolean(value);
    const currentState = setCeilingVisible(visible);
    console.info(\`[Gallery] Ceiling: \${currentState ? 'VISIBLE' : 'HIDDEN'} (local only)\`);
    return currentState;
  }

  function galleryCommand(input) {
    const match = String(input ?? '').trim().match(/^\/(fly|floor|ceiling)\s+(true|false)$/i);
    if (!match) {
      console.warn('Use /fly true|false, /floor true|false, or /ceiling true|false inside galleryCommand("...")');
      return false;
    }

    const command = match[1].toLowerCase();
    const value = match[2];
    if (command === 'fly') fly(value);
    else if (command === 'floor') galleryFloor(value);
    else galleryCeiling(value);
    return true;
  }

  // DevTools accepts JavaScript expressions, so slash commands are passed as strings.
  window.fly = fly;
  window.galleryFloor = galleryFloor;
  window.galleryCeiling = galleryCeiling;
  window.galleryCommand = galleryCommand;

  console.info('[Gallery] Cheats ready: fly(true/false), galleryFloor(true/false), galleryCeiling(true/false)');
  return { fly, galleryFloor, galleryCeiling, galleryCommand };
}

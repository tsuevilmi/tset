// Browser-console helpers for local gallery debugging.
export function installCheats({ setFlyMode }) {
  if (typeof setFlyMode !== 'function') {
    throw new TypeError('installCheats requires a setFlyMode function.');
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
    console.info(`[Gallery] Fly mode: ${currentState ? 'ON' : 'OFF'}`);
    return currentState;
  }

  function galleryCommand(input) {
    const match = String(input ?? '').trim().match(/^\/fly\s+(true|false)$/i);
    if (!match) {
      console.warn('Unknown gallery command. Try: galleryCommand("/fly true") or galleryCommand("/fly false")');
      return false;
    }
    fly(match[1]);
    return true;
  }

  // DevTools accepts JavaScript expressions, so the slash command is passed as a string.
  window.fly = fly;
  window.galleryCommand = galleryCommand;

  console.info('[Gallery] Console cheats ready: fly(true), fly(false), galleryCommand("/fly true")');
  return { fly, galleryCommand };
}

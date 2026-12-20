const SOLID_KEY = 'tf.solid';

export function initAppearance() {
  try {
    document.documentElement.toggleAttribute('data-solid', localStorage.getItem(SOLID_KEY) === 'true');
  } catch {
    // Keep the system default when storage is unavailable.
  }
}

export function setSolid(solid: boolean) {
  document.documentElement.toggleAttribute('data-solid', solid);
  try {
    localStorage.setItem(SOLID_KEY, String(solid));
  } catch {
    // The preference still applies for this tab.
  }
}

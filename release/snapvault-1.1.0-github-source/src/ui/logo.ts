/**
 * Monochrome SnapVault mark for Obsidian's ribbon and settings hero.
 * `addIcon` expects the inner SVG content (no outer <svg>) on a 0–100 viewBox.
 * An upward backup arrow sits inside a protective shield. Shapes are FILLED
 * with currentColor (no stroke-only outline): Obsidian icon consumers that
 * ignore or reset stroke presentation attributes still render this solid mark,
 * and it remains legible in both light and dark themes.
 */
export const SNAPVAULT_ICON_ID = "snapvault-logo";
export const SNAPVAULT_ICON_SVG = [
  '<path fill="currentColor" fill-rule="evenodd" d="',
  'M50 9.5 L83 20.8 V48 C83 65.8 68.5 81.2 50 89.5 C31.5 81.2 17 65.8 17 48 V20.8 Z ',
  'M50 17.5 L76 26.5 V48 C76 61.8 65.4 73.7 50 80.5 C34.6 73.7 24 61.8 24 48 V26.5 Z" />',
  '<path fill="currentColor" d="M50 33.5 L68 51.5 L61.5 58 L50 46.5 L38.5 58 L32 51.5 Z" />',
  '<rect x="44.5" y="41" width="11" height="36" rx="5.5" fill="currentColor" />',
].join("");

import { isPaletteId, paletteIndex, type PaletteId } from "@/lib/ripple/palettes";

export type RippleSettings = {
  viscosity: number;
  intensity: number;
  palette: PaletteId;
};

export const DEFAULT_SETTINGS: RippleSettings = {
  viscosity: 0.22,
  intensity: 0.62,
  palette: "abyss",
};

const STORAGE_KEY = "ripple-field-v1";

function clamp01(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

export function loadSettings(): RippleSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RippleSettings>;
    return {
      viscosity: clamp01(parsed.viscosity, DEFAULT_SETTINGS.viscosity),
      intensity: clamp01(parsed.intensity, DEFAULT_SETTINGS.intensity),
      palette: isPaletteId(parsed.palette) ? parsed.palette : DEFAULT_SETTINGS.palette,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: RippleSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode and quota failures should not break the water.
  }
}

export function settingsPaletteIndex(settings: RippleSettings): number {
  return paletteIndex(settings.palette);
}

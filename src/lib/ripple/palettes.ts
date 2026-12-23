export type PaletteId = "abyss" | "moon" | "ember" | "ink";

export type Palette = {
  id: PaletteId;
  name: string;
  deep: readonly [number, number, number];
  mid: readonly [number, number, number];
  shallow: readonly [number, number, number];
  foam: readonly [number, number, number];
  spec: readonly [number, number, number];
  /** CSS gradient for the colormap chip — simulation color, not chrome. */
  swatch: string;
};

export const PALETTES: readonly Palette[] = [
  {
    id: "abyss",
    name: "深海",
    deep: [0.015, 0.09, 0.11],
    mid: [0.04, 0.36, 0.4],
    shallow: [0.55, 0.88, 0.84],
    foam: [0.92, 0.98, 0.96],
    spec: [0.94, 0.99, 0.97],
    swatch: "linear-gradient(90deg, #072428, #3e8f8a 55%, #c9efe8)",
  },
  {
    id: "moon",
    name: "月白",
    deep: [0.07, 0.08, 0.1],
    mid: [0.32, 0.38, 0.46],
    shallow: [0.78, 0.83, 0.88],
    foam: [0.95, 0.96, 0.97],
    spec: [1, 0.99, 0.97],
    swatch: "linear-gradient(90deg, #141820, #6d7888 50%, #e6ebf0)",
  },
  {
    id: "ember",
    name: "余烬",
    deep: [0.09, 0.025, 0.015],
    mid: [0.48, 0.14, 0.04],
    shallow: [0.93, 0.58, 0.24],
    foam: [0.99, 0.9, 0.78],
    spec: [1, 0.95, 0.86],
    swatch: "linear-gradient(90deg, #2a0e0a, #b8431a 48%, #f0c48a)",
  },
  {
    id: "ink",
    name: "水墨",
    deep: [0.06, 0.06, 0.065],
    mid: [0.24, 0.24, 0.25],
    shallow: [0.8, 0.79, 0.75],
    foam: [0.95, 0.94, 0.91],
    spec: [0.97, 0.97, 0.96],
    swatch: "linear-gradient(90deg, #121214, #5c5c60 52%, #e4e0d8)",
  },
];

export function paletteIndex(id: PaletteId): number {
  const index = PALETTES.findIndex((palette) => palette.id === id);
  return index < 0 ? 0 : index;
}

export function isPaletteId(value: unknown): value is PaletteId {
  return PALETTES.some((palette) => palette.id === value);
}

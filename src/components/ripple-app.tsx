import { Slider, SliderRange, SliderThumb, SliderTrack } from "@radix-ui/react-slider";
import { useEffect, useRef, useState } from "react";
import { createRippleEngine, type RippleEngine, type RippleLive } from "@/lib/ripple/engine";
import { PALETTES, type PaletteId } from "@/lib/ripple/palettes";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  settingsPaletteIndex,
  type RippleSettings,
} from "@/lib/ripple/settings";

export function RippleApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RippleEngine | null>(null);
  const [viscosity, setViscosity] = useState(DEFAULT_SETTINGS.viscosity);
  const [intensity, setIntensity] = useState(DEFAULT_SETTINGS.intensity);
  const [palette, setPalette] = useState<PaletteId>(DEFAULT_SETTINGS.palette);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const liveRef = useRef<RippleLive>({
    viscosity: DEFAULT_SETTINGS.viscosity,
    intensity: DEFAULT_SETTINGS.intensity,
    paletteIndex: 0,
    clearRequested: false,
    reducedMotion: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stored = loadSettings();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const live = liveRef.current;
    live.viscosity = stored.viscosity;
    live.intensity = stored.intensity;
    live.paletteIndex = settingsPaletteIndex(stored);
    live.reducedMotion = motion.matches;
    setViscosity(stored.viscosity);
    setIntensity(stored.intensity);
    setPalette(stored.palette);

    const onMotion = () => {
      live.reducedMotion = motion.matches;
    };
    motion.addEventListener("change", onMotion);

    let engine: RippleEngine;
    try {
      engine = createRippleEngine(canvas, live);
    } catch (err) {
      setError(err instanceof Error ? err.message : "水面无法启动");
      motion.removeEventListener("change", onMotion);
      return;
    }
    engineRef.current = engine;
    engine.start();
    return () => {
      motion.removeEventListener("change", onMotion);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  function persist(next: RippleSettings) {
    saveSettings(next);
  }

  function onViscosity(value: number) {
    const next = value / 100;
    setViscosity(next);
    liveRef.current.viscosity = next;
    persist({ viscosity: next, intensity, palette });
  }

  function onIntensity(value: number) {
    const next = value / 100;
    setIntensity(next);
    liveRef.current.intensity = next;
    persist({ viscosity, intensity: next, palette });
  }

  function onPalette(id: PaletteId, index: number) {
    setPalette(id);
    liveRef.current.paletteIndex = index;
    persist({ viscosity, intensity, palette: id });
  }

  function onClear() {
    liveRef.current.clearRequested = true;
    setNotice("水面已清空");
  }

  return (
    <main className="app-screen relative w-full overflow-hidden bg-bg text-fg select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none bg-bg"
        aria-label="涟漪水面。按住并拖动以激起会向外扩散的波纹。"
      />
      <div className="overlay-pad pointer-events-none absolute inset-0 flex flex-col justify-between gap-3">
        <header className="head-in pointer-events-none w-fit shrink-0 rounded-lg border border-border bg-elevated px-4 py-3">
          <h1 className="wordmark font-display text-3xl leading-tight text-fg">涟漪</h1>
          <p className="subtitle mt-2 max-w-xs text-sm leading-normal text-muted">
            按住拖动，波纹会散开并渐渐平息
          </p>
        </header>

        <section
          className="dock-in pointer-events-auto flex w-full max-w-md min-h-0 shrink flex-col gap-4 self-center overflow-auto rounded-xl border border-border bg-elevated p-4"
          aria-label="水面控制"
        >
          {error ? (
            <p className="text-sm leading-normal text-fg" role="alert">
              {error}
            </p>
          ) : (
            <>
              <Field
                label="黏度"
                value={viscosity}
                onChange={onViscosity}
              />
              <Field
                label="波浪强度"
                value={intensity}
                onChange={onIntensity}
              />
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-fg" id="colormap-label">
                  色彩
                </span>
                <div
                  className="grid grid-cols-4 gap-1 rounded-md bg-bg p-1"
                  role="radiogroup"
                  aria-labelledby="colormap-label"
                >
                  {PALETTES.map((item, index) => {
                    const selected = item.id === palette;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={selected ? "map-btn map-btn-on" : "map-btn"}
                        onClick={() => onPalette(item.id, index)}
                      >
                        <span className="map-swatch" style={{ background: item.swatch }} />
                        {item.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="button" className="clear-btn" onClick={onClear}>
                清空水面
              </button>
              <p className="sr-only" aria-live="polite">
                {notice}
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const shown = Math.round(value * 100);
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-fg">{label}</span>
        <span className="text-sm text-muted tabular-nums">{shown}</span>
      </span>
      <Slider
        className="relative flex h-11 w-full touch-none items-center"
        min={0}
        max={100}
        step={1}
        value={[shown]}
        onValueChange={(next) => onChange(next[0] ?? shown)}
        aria-label={label}
      >
        <SliderTrack className="relative h-1 w-full grow overflow-hidden rounded-full bg-border">
          <SliderRange className="absolute h-full bg-accent" />
        </SliderTrack>
        <SliderThumb className="slider-thumb relative block size-11 cursor-pointer rounded-full outline-none">
          <span className="pointer-events-none absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg" />
        </SliderThumb>
      </Slider>
    </label>
  );
}

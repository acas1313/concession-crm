import { CRITERIA } from "./constants";
import { first, run } from "./db";
import { DEFAULT_TIERS, DEFAULT_WEIGHTS, type Tiers, type Weights } from "./scoring";

export interface Settings {
  /** The global pause switch. Anything that sends on its own must check this first. */
  paused: boolean;
  weights: Weights;
  tiers: Tiers;
  home: { label: string; lat: number; lng: number };
}

export const DEFAULT_SETTINGS: Settings = {
  paused: false,
  weights: DEFAULT_WEIGHTS,
  tiers: DEFAULT_TIERS,
  home: { label: "New Brunswick, NJ", lat: 40.4862, lng: -74.4518 },
};

export async function getSettings(): Promise<Settings> {
  const row = await first<{ value: string }>("SELECT value FROM settings WHERE key = 'app'");
  let saved: Partial<Settings> = {};
  try {
    saved = row ? (JSON.parse(row.value) as Partial<Settings>) : {};
  } catch {
    saved = {};
  }
  const weights = { ...DEFAULT_WEIGHTS };
  for (const c of CRITERIA) {
    const w = saved.weights?.[c.key];
    if (typeof w === "number" && w >= 0 && w <= 100) weights[c.key] = w;
  }
  return {
    paused: saved.paused === true,
    weights,
    tiers: { ...DEFAULT_TIERS, ...(saved.tiers ?? {}) },
    home: { ...DEFAULT_SETTINGS.home, ...(saved.home ?? {}) },
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await run("INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(settings));
}

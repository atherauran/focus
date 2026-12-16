import type { AmbienceId } from './engine/ambience';
import type { History } from './composer/piece';
import type { Feedback, Params, Style } from './composer/types';

export type PresetId = 'study' | 'reading' | 'coding' | 'sleep' | 'custom';

export const PRESETS: Record<Exclude<PresetId, 'custom'>, Params> = {
  study: { energy: 0.5, mood: 0.6, space: 0.4, complexity: 0.4 },
  reading: { energy: 0.2, mood: 0.45, space: 0.6, complexity: 0.32 },
  coding: { energy: 0.72, mood: 0.45, space: 0.28, complexity: 0.72 },
  sleep: { energy: 0.04, mood: 0.35, space: 0.9, complexity: 0.12 },
};

export const PRESET_ORDER: PresetId[] = ['study', 'reading', 'coding', 'sleep', 'custom'];
export const PRESET_LABEL: Record<PresetId, string> = { study: 'Study', reading: 'Reading', coding: 'Coding', sleep: 'Sleep', custom: 'Custom' };

const ARRANGEMENT_LABELS: Record<string, string> = {
  'solo-piano': 'Solo Piano',
  'rhodes-trio': 'Rhodes Trio',
  'lofi-keys': 'Lo-fi Keys',
  'lofi-guitar': 'Lo-fi Guitar',
  'pads-bells': 'Pads & Bells',
  'piano-glass': 'Piano & Glass',
  'vibes-quartet': 'Vibes Quartet',
  bossa: 'Bossa Nova',
  'harp-lullaby': 'Harp Lullaby',
  'folk-guitar': 'Folk Guitar',
  'rhodes-ballad': 'Rhodes Ballad',
  'felt-strings': 'Felt & Strings',
  'felt-solo': 'Felt Piano',
  chamber: 'Chamber',
  pulse: 'Pulse',
  'tape-keys': 'Tape Keys',
  'tape-guitar': 'Tape Guitar',
  'tape-piano': 'Tape Piano',
  'minimal-pulse': 'Minimal Pulse',
  'glass-harp': 'Glass Harp',
  'moonlit-piano': 'Moonlit Piano',
  'satie-waltz': 'Satie Waltz',
  'midnight-jazz': 'Midnight Jazz',
  'guitar-trio': 'Guitar Trio',
  'nordic-folk': 'Nordic Folk',
  'bossa-piano': 'Bossa Piano',
};

const STYLE_LABELS: Record<Style, string> = {
  lofi: 'Lo-fi',
  jazz: 'Jazz',
  ballad: 'Ballad',
  ambient: 'Ambient',
  bossa: 'Bossa',
  folk: 'Folk',
  waltz: 'Waltz',
  cinematic: 'Cinematic',
  beats: 'Beats',
  minimal: 'Minimal',
  nocturne: 'Nocturne',
};

export const arrangementLabel = (id: string) =>
  ARRANGEMENT_LABELS[id] ?? id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const styleLabel = (style: Style) => STYLE_LABELS[style] ?? style;

const KEY = 'focus.v1';

export interface Saved {
  preset: PresetId;
  custom: Params;
  tempo: number | null;
  volume: number;
  ambience: AmbienceId;
  ambienceVolume: number;
}

export function loadSaved(): Saved {
  const fallback: Saved = {
    preset: 'study',
    custom: { ...PRESETS.study },
    tempo: null,
    volume: 0.88,
    ambience: 'off',
    ambienceVolume: 0.6,
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const s = JSON.parse(raw) as Partial<Saved>;
    return { ...fallback, ...s, custom: { ...fallback.custom, ...s.custom } };
  } catch {
    return fallback;
  }
}

export function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings just won't persist */
  }
}

const HISTORY_KEY = 'focus.history';

/** Recently played arrangements and keys, so a new session doesn't open like the last one. */
export function loadHistory(): History | undefined {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? 'null') as History | null;
    return h && Array.isArray(h.arrangements) && Array.isArray(h.tonics) ? h : undefined;
  } catch {
    return undefined;
  }
}

export function saveHistory(h: History) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  } catch {
    /* storage unavailable */
  }
}

const FEEDBACK_KEY = 'focus.feedback';

export function loadFeedback(): Feedback[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FEEDBACK_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is Feedback =>
        x && typeof x.id === 'string' && typeof x.arrangement === 'string' && typeof x.style === 'string' && (x.vote === 1 || x.vote === -1),
    );
  } catch {
    return [];
  }
}

export function saveFeedback(items: Feedback[]) {
  try {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable */
  }
}

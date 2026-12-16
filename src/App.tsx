import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import type { Feedback, Params, Style } from './composer/types';
import { Ambience, AMBIENCE_LABELS, type AmbienceId } from './engine/ambience';
import { Engine } from './engine/engine';
import {
  PRESETS,
  PRESET_LABEL,
  PRESET_ORDER,
  PresetId,
  arrangementLabel,
  loadFeedback,
  loadHistory,
  loadSaved,
  save,
  saveFeedback,
  saveHistory,
  styleLabel,
} from './presets';

type Status = 'idle' | 'loading' | 'playing';

interface NowPlaying {
  piece: number;
  arrangement: string;
  style: Style;
}

const SLIDERS: { key: keyof Params; label: string }[] = [
  { key: 'energy', label: 'Energy' },
  { key: 'mood', label: 'Mood' },
  { key: 'space', label: 'Space' },
  { key: 'complexity', label: 'Complexity' },
];

const valuesFor = (id: PresetId, custom: Params) => (id === 'custom' ? custom : PRESETS[id]);

function ThumbIcon({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden style={up ? undefined : { transform: 'scaleY(-1)' }}>
      <path d="M9.5 11.2 12.6 4.8a1.4 1.4 0 0 1 2.6.8l-.6 3.9h4.1a1.8 1.8 0 0 1 1.7 2.2l-1.2 5.4a2.2 2.2 0 0 1-2.1 1.7H9.5v-7.6ZM4.5 11.2h3v7.6h-3a.8.8 0 0 1-.8-.8V12a.8.8 0 0 1 .8-.8Z" />
    </svg>
  );
}

export default function App() {
  const saved = useRef(loadSaved()).current;
  const [preset, setPreset] = useState<PresetId>(saved.preset);
  const [custom, setCustom] = useState<Params>(saved.custom);
  const [params, setParams] = useState<Params>(valuesFor(saved.preset, saved.custom));
  const [tempo, setTempo] = useState<number | null>(saved.tempo);
  const [volume, setVolume] = useState<number>(saved.volume);
  const [ambience, setAmbience] = useState<AmbienceId>(saved.ambience);
  const [ambienceVolume, setAmbienceVolume] = useState(saved.ambienceVolume);
  const [ambienceError, setAmbienceError] = useState(false);
  const [feedback, setFeedback] = useState<Feedback[]>(() => loadFeedback());
  const [showFeedback, setShowFeedback] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [switching, setSwitching] = useState(false);
  const [liveTempo, setLiveTempo] = useState<number | null>(null);
  const [tuning, setTuning] = useState(false);
  const [status, setStatus] = useState<Status>('idle');

  const engine = useRef<Engine | null>(null);
  const ambienceEngine = useRef<Ambience | null>(null);
  const sessionSeed = useRef<number>(0);
  const glow = useRef<HTMLButtonElement>(null);
  const paramsRef = useRef(params);
  const feedbackRef = useRef(feedback);
  const volumeRef = useRef(volume);

  useEffect(() => {
    save({ preset, custom, tempo, volume, ambience, ambienceVolume });
  }, [preset, custom, tempo, volume, ambience, ambienceVolume]);

  useEffect(() => {
    feedbackRef.current = feedback;
    saveFeedback(feedback);
    engine.current?.setFeedback(feedback);
    if (feedback.length === 0) setShowFeedback(false);
  }, [feedback]);

  useEffect(() => {
    volumeRef.current = volume;
    engine.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    setAmbienceError(false);
    const sound = status === 'playing' ? ambience : 'off';
    if (sound !== 'off') ambienceEngine.current ??= new Ambience();
    void ambienceEngine.current?.select(sound).catch(() => setAmbienceError(true));
  }, [status, ambience]);

  useEffect(() => {
    ambienceEngine.current?.setVolume(ambienceVolume);
  }, [status, ambience, ambienceVolume]);

  const apply = useCallback((p: Params) => {
    paramsRef.current = p;
    setParams(p);
    engine.current?.setParams(p);
  }, []);

  const choosePreset = (id: PresetId) => {
    setPreset(id);
    apply(valuesFor(id, custom));
  };

  const onSlider = (key: keyof Params, v: number) => {
    const p = { ...paramsRef.current, [key]: v };
    apply(p);
    setPreset('custom');
    setCustom(p);
  };

  const nextPiece = useCallback(() => {
    if (engine.current?.next()) setSwitching(true);
  }, []);

  const toggle = useCallback(async () => {
    if (status === 'loading') return;
    if (status === 'playing') {
      engine.current?.stop();
      setStatus('idle');
      setNowPlaying(null);
      setSwitching(false);
      return;
    }
    setStatus('loading');
    // Nothing here needs low latency; bigger audio buffers roughly halve the audio thread's CPU.
    if (!engine.current) Tone.setContext(new Tone.Context({ latencyHint: 'playback', lookAhead: 0.2 }));
    await Tone.start();
    if (!engine.current) {
      const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
      sessionSeed.current = seed;
      engine.current = new Engine({
        seed,
        params: paramsRef.current,
        history: loadHistory(),
        feedback: feedbackRef.current,
        volume: volumeRef.current,
        onBar: (bar) => {
          setLiveTempo(Math.round(engine.current!.currentTempo));
          const piece = engine.current?.composer.current;
          if (piece && !bar.gap) {
            setNowPlaying((prev) => {
              if (prev?.piece === piece.index && prev.arrangement === piece.arr.id) return prev;
              setSwitching(false);
              return { piece: piece.index, arrangement: piece.arr.id, style: piece.arr.style };
            });
          }
          if (bar.bar === 0 && !bar.gap) saveHistory(engine.current!.composer.history);
        },
      });
    }
    engine.current.tempoOverride = tempo;
    engine.current.setParams(paramsRef.current);
    engine.current.setVolume(volumeRef.current);
    engine.current.setFeedback(feedbackRef.current);
    await engine.current.start();
    setStatus('playing');
  }, [status, tempo]);

  useEffect(() => {
    if (engine.current) engine.current.tempoOverride = tempo;
  }, [tempo]);

  // Space toggles playback (unless typing somewhere).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      if ((e.target as HTMLElement).closest('button, input, select, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
      void toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  // OS media controls.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: nowPlaying ? arrangementLabel(nowPlaying.arrangement) : 'Focus',
      artist: nowPlaying ? styleLabel(nowPlaying.style) : undefined,
    });
    navigator.mediaSession.setActionHandler('play', () => status !== 'playing' && void toggle());
    navigator.mediaSession.setActionHandler('pause', () => status === 'playing' && void toggle());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextPiece());
    navigator.mediaSession.playbackState = status === 'playing' ? 'playing' : 'paused';
  }, [status, toggle, nowPlaying, nextPiece]);

  // The button breathes with the music (throttled to ~24 fps and paused when hidden).
  useEffect(() => {
    if (status !== 'playing') {
      glow.current?.style.setProperty('--glow', '0');
      return;
    }
    let raf = 0;
    let smooth = 0;
    let shown = '';
    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 40) {
        last = now;
        const m = engine.current?.meter?.getValue();
        const v = typeof m === 'number' ? m : 0;
        smooth += (Math.min(1, v * 3) - smooth) * 0.14;
        const next = smooth.toFixed(2);
        if (next !== shown) glow.current?.style.setProperty('--glow', (shown = next));
      }
      raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(tick);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [status]);

  const currentVoteId = nowPlaying ? `${sessionSeed.current}-${nowPlaying.piece}` : null;
  const currentVote = currentVoteId ? (feedback.find((f) => f.id === currentVoteId)?.vote ?? null) : null;

  const voteCurrent = (vote: 1 | -1) => {
    if (!nowPlaying || !currentVoteId) return;
    setFeedback((prev) => {
      const existing = prev.find((f) => f.id === currentVoteId);
      if (existing?.vote === vote) return prev.filter((f) => f.id !== currentVoteId);
      const entry: Feedback = {
        id: currentVoteId,
        arrangement: nowPlaying.arrangement,
        style: nowPlaying.style,
        vote,
        at: Date.now(),
      };
      return [entry, ...prev.filter((f) => f.id !== currentVoteId)];
    });
  };

  const removeFeedback = (id: string) => {
    setFeedback((prev) => prev.filter((f) => f.id !== id));
  };

  const shownTempo = tempo ?? liveTempo;

  return (
    <main className="app">
      <div className="top">
        <div className="transport">
          <button
            ref={glow}
            className={`play ${status}`}
            onClick={() => void toggle()}
            aria-label={status === 'playing' ? 'Stop' : 'Play'}
          >
            {status === 'playing' ? (
              <svg viewBox="0 0 24 24" aria-hidden><rect x="7" y="7" width="10" height="10" rx="1.5" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden><path d="M9 6.5v11a.6.6 0 0 0 .9.5l8.6-5.5a.6.6 0 0 0 0-1L9.9 6a.6.6 0 0 0-.9.5z" /></svg>
            )}
          </button>
          <button
            className={`next ${switching ? 'switching' : ''}`}
            onClick={nextPiece}
            disabled={status !== 'playing' || switching}
            aria-label={switching ? 'Switching to next piece' : 'Next piece'}
            title={switching ? 'Switching…' : 'Next piece'}
          >
            <svg viewBox="0 0 24 24" aria-hidden><path d="M6.5 7.2v9.6a.5.5 0 0 0 .8.4l6.6-4.8a.5.5 0 0 0 0-.8L7.3 6.8a.5.5 0 0 0-.8.4z" /><rect x="15.5" y="6.5" width="2" height="11" rx="0.8" /></svg>
          </button>
        </div>

        <div className={`now-playing ${nowPlaying ? 'visible' : ''}`}>
          {nowPlaying && (
            <>
              <div className="piece-info">
                <span className="piece-name">{arrangementLabel(nowPlaying.arrangement)}</span>
                <span className="piece-style">{styleLabel(nowPlaying.style)}</span>
              </div>
              <div className="vote-group">
                <button
                  className={`vote ${currentVote === -1 ? 'down' : ''}`}
                  onClick={() => voteCurrent(-1)}
                  aria-label="Play less like this"
                  aria-pressed={currentVote === -1}
                  title="Less like this"
                >
                  <ThumbIcon up={false} />
                </button>
                <button
                  className={`vote ${currentVote === 1 ? 'up' : ''}`}
                  onClick={() => voteCurrent(1)}
                  aria-label="Play more like this"
                  aria-pressed={currentVote === 1}
                  title="More like this"
                >
                  <ThumbIcon up={true} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <section className="sliders">
        {SLIDERS.map(({ key, label }) => (
          <label key={key} className="slider">
            <span>{label}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={params[key]}
              style={{ '--v': params[key] } as React.CSSProperties}
              onChange={(e) => onSlider(key, Number(e.target.value))}
            />
          </label>
        ))}

        <div className="slider">
          <span id="ambience-label">Ambience</span>
          <div className="ambience-options" role="group" aria-labelledby="ambience-label">
            {(Object.keys(AMBIENCE_LABELS) as AmbienceId[]).map((id) => (
              <button key={id} type="button" aria-pressed={ambience === id} onClick={() => setAmbience(id)}>
                {AMBIENCE_LABELS[id]}
              </button>
            ))}
          </div>
        </div>

        <div className="slider-divider" />

        <label className="slider">
          <span>Music volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            style={{ '--v': volume } as React.CSSProperties}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Music volume"
          />
        </label>
        <label className="slider">
          <span>Sound level</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={ambienceVolume}
            disabled={ambience === 'off'}
            style={{ '--v': ambienceVolume } as React.CSSProperties}
            onChange={(e) => setAmbienceVolume(Number(e.target.value))}
            aria-label="Ambience volume"
          />
        </label>
        {ambienceError && <p className="ambience-error" role="status">Ambience couldn’t load. Try another sound or restart playback.</p>}
      </section>

      <nav className="presets">
        {PRESET_ORDER.map((id) => (
          <button key={id} className={id === preset ? 'on' : ''} onClick={() => choosePreset(id)}>
            {PRESET_LABEL[id]}
          </button>
        ))}
      </nav>

      <div className="footer">
        <div className="tempo">
          {tuning ? (
            <div className="tempo-row">
              <input
                type="range"
                min={50}
                max={140}
                step={1}
                value={shownTempo ?? 80}
                style={{ '--v': ((shownTempo ?? 80) - 50) / 90 } as React.CSSProperties}
                onChange={(e) => setTempo(Number(e.target.value))}
                aria-label="Tempo"
              />
              <span className="bpm">{shownTempo ?? '–'}</span>
              <button
                className={`auto ${tempo === null ? 'on' : ''}`}
                onClick={() => setTempo(tempo === null ? (shownTempo ?? 80) : null)}
              >
                auto
              </button>
              <button className="close" onClick={() => setTuning(false)} aria-label="Close">×</button>
            </div>
          ) : (
            <div className="footer-links">
              <button className="bpm-readout" onClick={() => setTuning(true)}>
                {shownTempo ? `${shownTempo} bpm` : 'tempo'}
              </button>
              {feedback.length > 0 && (
                <button
                  className={`bpm-readout ${showFeedback ? 'active' : ''}`}
                  onClick={() => setShowFeedback((s) => !s)}
                >
                  feedback ({feedback.length})
                </button>
              )}
            </div>
          )}
        </div>

        {showFeedback && feedback.length > 0 && (
          <section className="feedback-panel" aria-label="Saved feedback">
            <div className="feedback-header">
              <span>Style bias</span>
              <div className="feedback-actions">
                {feedback.length > 1 && (
                  <button className="feedback-clear" onClick={() => setFeedback([])}>Clear</button>
                )}
                <button className="close" onClick={() => setShowFeedback(false)} aria-label="Close">×</button>
              </div>
            </div>
            <ul className="feedback-list">
              {feedback.map((item) => (
                <li key={item.id} className="feedback-item">
                  <span className={`feedback-vote ${item.vote === 1 ? 'up' : 'down'}`} aria-label={item.vote === 1 ? 'Liked' : 'Disliked'}>
                    <ThumbIcon up={item.vote === 1} />
                  </span>
                  <span className="feedback-name">{arrangementLabel(item.arrangement)}</span>
                  <span className="feedback-style">{styleLabel(item.style)}</span>
                  <button
                    className="feedback-remove"
                    onClick={() => removeFeedback(item.id)}
                    aria-label={`Remove feedback for ${arrangementLabel(item.arrangement)}`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

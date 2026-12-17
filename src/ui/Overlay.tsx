import { useEffect, useRef, useState } from 'react';
import { clock, replay, STAGES } from '../timeline';
import { useUI } from '../store';
import { landedBy, type WordStats } from '../words/sampling';
import type { WordEntry } from '../words/types';

const fmt = (n: number) => n.toLocaleString('en-US');

/** Minimal code-art overlay: counters, stage chips, JSON feed and controls. */
export function Overlay({ stats, entries }: { stats: WordStats; entries: WordEntry[] }) {
  const { speed, setSpeed, showSurfaces, toggleSurfaces, setOrbit, orbit } = useUI();
  const [now, setNow] = useState({ t: 0, words: 0, langs: 0 });
  const [lines, setLines] = useState<string[]>([]);
  const typing = useRef({ full: '', shown: 0, lastLanded: 0, lastLine: 0 });
  const [current, setCurrent] = useState('');

  // counters, 10× a second
  useEffect(() => {
    const id = setInterval(() => {
      const t = clock.t;
      let langs = 0;
      stats.langFirst.forEach((first) => first <= t && langs++);
      setNow({ t, words: landedBy(stats, t), langs });
    }, 100);
    return () => clearInterval(id);
  }, [stats]);

  // the JSON feed: type out the most recently placed entry, character by character
  useEffect(() => {
    const id = setInterval(() => {
      const ty = typing.current;
      const landed = landedBy(stats, clock.t);
      if (landed < ty.lastLanded) {
        // replay
        ty.lastLanded = 0;
        ty.full = '';
        ty.shown = 0;
        setLines([]);
      }
      if (ty.shown < ty.full.length) {
        ty.shown = Math.min(ty.full.length, ty.shown + 2 + Math.floor(Math.random() * 2));
        setCurrent(ty.full.slice(0, ty.shown));
        return;
      }
      if (landed > ty.lastLanded && performance.now() - ty.lastLine > 220) {
        if (ty.full) setLines((l) => [...l.slice(-7), ty.full]);
        const e = entries[stats.order[landed - 1]];
        ty.full = `{ "element": "${e.element}", "lang": "${e.lang}", "text": "${e.text}" },`;
        ty.shown = 0;
        ty.lastLanded = landed;
        ty.lastLine = performance.now();
      }
    }, 28);
    return () => clearInterval(id);
  }, [stats, entries]);

  const onReplay = () => {
    replay();
    setOrbit(false);
  };

  return (
    <div className="overlay">
      <div className="counters">
        <div>
          <span className="k">words written</span> <span className="v">{fmt(now.words)}</span>
          <span className="d"> / {fmt(stats.total)}</span>
        </div>
        <div>
          <span className="k">languages</span> <span className="v">{now.langs}</span>
          <span className="d"> / {stats.langCount}</span>
        </div>
        <div className="time">t = {now.t.toFixed(1)}s</div>
      </div>

      <div className="feed">
        <div className="feed-title">words.json</div>
        {lines.map((l, i) => (
          <div key={i} className="line" style={{ opacity: 0.35 + (i / Math.max(1, lines.length)) * 0.5 }}>
            {l}
          </div>
        ))}
        <div className="line cur">
          {current}
          <span className="caret">▍</span>
        </div>
      </div>

      <div className="controls">
        <button onClick={onReplay}>↺ Replay</button>
        <div className="seg">
          {([1, 2, 4] as const).map((s) => (
            <button key={s} className={speed === s ? 'on' : ''} onClick={() => setSpeed(s)}>
              {s}×
            </button>
          ))}
        </div>
        <div className="seg">
          <button className={!showSurfaces ? 'on' : ''} onClick={() => showSurfaces && toggleSurfaces()}>
            show only words
          </button>
          <button className={showSurfaces ? 'on' : ''} onClick={() => !showSurfaces && toggleSurfaces()}>
            words + realistic surfaces
          </button>
        </div>
        {orbit && <span className="hint">drag to look around</span>}
      </div>

      <div className="stages">
        {STAGES.map((s, i) => {
          const state = now.t >= s.end ? 'done' : now.t >= s.start ? 'active' : '';
          return (
            <div key={s.id} className={`chip ${state}`}>
              <span className="n">{i + 1}</span> {s.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}

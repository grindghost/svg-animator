import { useState } from 'preact/hooks';
import { ANIMATIONS, animationDef, type Params } from '@/anim/catalog';
import type { Rect } from '@/core/geometry';
import { ATHLETES } from '../art/roster';
import { openInEditor } from '../handoff';
import { Stretch } from '../Mark';
import { MOVES } from './book';
import { download, fileOf, Num, Pick, Scene, spec, TEAM, TEAM_HEX, type Subject } from './live';

const CAST = [['bounce-alt', 'frog'], ['beating', 'heart'], ['swim', 'fish'], ['fade', 'ghost'], ['tremble', 'alarm clock'], ['flip-horizontal', 'coin']] as const;
const SUBJECTS: Record<string, Subject> = Object.fromEntries(CAST.map(([type, name]) => [name, { id: name.replace(' ', '-'), move: ATHLETES[type]!.move }]));

/** Moves that make sense on any drawing, without preparing anything. */
const VERBS = ANIMATIONS.filter((a) => !['offset-path', 'stroke-dash', 'scroll-vertical'].includes(a.type)).map((a) => [a.type, MOVES[a.type]!.verb] as const);
/** Friendlier starting points than the catalog's, at this size. Maximums keep the drawing on its floor. */
const START: Record<string, Params> = { 'bounce-alt': { height: 58 }, bounce: { height: 80 }, tremble: { intensity: 4 }, swim: { intensity: 1.8 }, breath: { amount: 0.1 }, orbit: { diameter: 90 }, yoyo: { direction: 'right' }, bungee: { distance: 50, direction: 'right' }, squeeze: { amount: 0.3 }, fade: { back: true, to: 0.1 }, boiled: { intensity: 12 } };
const LIMIT: Record<string, number> = { height: 110, distance: 90, diameter: 130, amplitude: 1.6 };
const REPEATS = [['0', 'forever'], ['1', 'once'], ['2', 'twice'], ['3', 'three times']] as const;
const VIEW = '-60 -80 320 320';

export function Hero({ onError }: { onError: (m: string) => void }) {
  const [who, setWho] = useState('frog');
  const [type, setType] = useState('bounce-alt');
  const [params, setParams] = useState<Params>(START['bounce-alt']!);
  const [every, setEvery] = useState(0.8);
  const [repeat, setRepeat] = useState('0');
  const [box, setBox] = useState<Rect | null>(null);

  const def = animationDef(type)!;
  const note = MOVES[type]!;
  const pd = note.say && def.params.find((p) => p.key === note.say![1]);
  const subject = SUBJECTS[who]!;
  const specs = [spec(type, params, { duration: every, ...(repeat !== '0' ? { repeat: Number(repeat) } : {}) })];
  const team = TEAM[def.group];
  const file = () => fileOf(subject, specs, box, VIEW, TEAM_HEX[def.group]);
  const name = `${who.replace(' ', '-')}-${note.verb.replace(/\s/g, '-')}.svg`;

  return (
    <section class="book-hero" aria-labelledby="book-title">
      <div class="book-words">
        <h1 id="book-title">The playbook. <span>Read it with your hands: every underlined word is a control.</span></h1>
        <p class="sentence">
          Take a{who === 'alarm clock' ? 'n' : ''}{' '}
          <Pick label="Drawing" value={who} options={CAST.map(([, n]) => [n, n])} onChange={setWho} />. Make it{' '}
          <Pick
            label="Move"
            value={type}
            options={VERBS}
            onChange={(t) => {
              setType(t);
              setParams(START[t] ?? {});
              setEvery(Math.max(0.5, animationDef(t)!.duration));
            }}
          />{' '}
          {pd?.kind === 'number' && (
            <>
              {note.say![0]}{' '}
              <Num label={pd.label} value={Number(params[pd.key] ?? pd.default)} min={pd.min} max={Math.min(pd.max, LIMIT[pd.key] ?? pd.max)} step={pd.step} unit={pd.unit} onChange={(v) => setParams({ ...params, [pd.key]: v })} />
              {note.say![2] && ` ${note.say![2]}`}
            </>
          )}
          , every <Num label="Duration" value={every} min={0.4} max={6} step={0.1} unit="s" onChange={setEvery} />,{' '}
          <Pick label="Repeat" value={repeat} options={REPEATS} onChange={setRepeat} />.
        </p>
        <div class="actions">
          <button class="paint-btn is-ink" onClick={() => download(name, file())}><Stretch>Keep this file</Stretch></button>
          <button class="paint-btn" onClick={() => {
            const error = openInEditor(name, file());
            if (error) onError(error);
          }}><Stretch>Open it in the editor</Stretch></button>
        </div>
      </div>
      <div class={`book-stage is-${team}`}>
        <Scene subject={subject} specs={specs} view={VIEW} restart={`${who}${type}${repeat}`} onBox={setBox} label={`A ${who}, animated with ${def.label}`} />
        <p>In the editor, this move is <strong>{def.label}</strong>, in <strong>{def.group}</strong>.</p>
      </div>
    </section>
  );
}

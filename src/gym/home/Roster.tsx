import { useState } from 'preact/hooks';
import type { Group } from '@/anim/catalog';
import { athleteFile, MOVE_COUNT, ROSTER, type Entry } from '../art/roster';
import { openInEditor } from '../handoff';
import { Stretch } from '../Mark';
import { blowWhistle, isTouch, mode } from '../motion';
import { Figure } from './Figure';

const TEAMS: { group: Group; color: string; line: string }[] = [
  { group: 'Emphasis', color: 'red', line: 'Look here. Moves done on the spot, to point at what matters.' },
  { group: 'Motion', color: 'blue', line: 'Go there. Moves that need some floor.' },
  { group: 'Effects', color: 'green', line: 'Same place, different state. Light, focus and line.' },
];

/** The whistle in the center circle: everybody moves, everybody stops. */
export function Whistle() {
  const all = mode.value === 'all';
  return (
    <div class="gap gap-whistle" data-cross="loop">
      <button
        class={`whistle${all ? ' is-on' : ''}`}
        data-loop=""
        aria-pressed={all}
        onClick={() => {
          blowWhistle();
          mode.value = all ? 'free' : 'all';
        }}
      >
        <svg viewBox="0 0 120 80" aria-hidden="true">
          <path d="M4 12H70V20H112V44H78A33 33 0 1 1 22 26H4Z" fill="currentColor" />
          <circle class="whistle-pea" cx="48" cy="46" r="12" fill="#e5402a" />
        </svg>
        <span>{all ? 'At ease' : 'Everybody up!'}</span>
      </button>
    </div>
  );
}

export function Roster({ onError }: { onError: (m: string) => void }) {
  return (
    <section class="roster" id="moves" aria-labelledby="moves-title">
      <header class="roster-head">
        <h2 id="moves-title" class="h-floor">{MOVE_COUNT} moves, three&nbsp;teams.</h2>
        <p class="lead">Point at anyone, or tap them, to see the move. The faint outlines are its real path, frozen. Every one can be tuned: speed, size, direction, origin.</p>
      </header>
      {TEAMS.map((t) => (
        <div class={`team is-${t.color}`} key={t.group}>
          <div class="team-title">
            <h3>{t.group}</h3>
            <p>{t.line}</p>
          </div>
          {ROSTER.filter((e) => e.def.group === t.group).map((e) => (
            <Player key={e.def.type} entry={e} onError={onError} />
          ))}
        </div>
      ))}
    </section>
  );
}

function Player({ entry, onError }: { entry: Entry; onError: (m: string) => void }) {
  const [up, setUp] = useState(false);
  const { athlete, def, no } = entry;
  const active = mode.value === 'all' || (mode.value !== 'still' && up);
  const take = () => {
    const file = athleteFile(athlete);
    const error = openInEditor(file.name, file.text);
    if (error) onError(error);
  };
  return (
    <article class={`player at-${def.type}`} onPointerEnter={(e) => !isTouch(e) && setUp(true)} onPointerLeave={(e) => !isTouch(e) && setUp(false)} onClick={(e) => isTouch(e) && setUp((v) => !v)} onFocusIn={() => setUp(true)} onFocusOut={() => setUp(false)}>
      <span class="player-no" aria-hidden="true">{no}</span>
      <Figure athlete={athlete} active={active} />
      <div class="player-foot">
        <h4>{def.label}</h4>
        <button class="player-take" onClick={take} aria-label={`Open the ${athlete.name.toLowerCase()} (${def.label}) in the editor`}>
          <Stretch>Edit</Stretch>
        </button>
      </div>
    </article>
  );
}

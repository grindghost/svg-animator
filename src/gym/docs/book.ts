/** The playbook's words that are data: chapters, moves, shortcuts, fixes. Search reads them too. */

export const CHAPTERS = [
  ['first-minute', 'Your first minute', 'open click move export download start begin'],
  ['prepare', 'Prepare the drawing', 'illustrator figma inkscape layers names groups ids import'],
  ['moves', 'The 23 moves', 'animations catalog parameters settings reference'],
  ['timing', 'Timing', 'duration delay repeat loop once speed'],
  ['origin', 'Origin', 'pivot anchor center rotate around'],
  ['stacking', 'Stacking moves', 'combine several order multiple mute copy paste'],
  ['paths', 'Follow a path', 'trajectory route motion draw line'],
  ['desk', 'Draw and edit', 'tools pen text fonts colors shapes pathfinder mask artboard images'],
  ['keys', 'Keyboard', 'shortcuts hotkeys'],
  ['file', 'Inside the file', 'smil code metadata xml javascript reopen'],
  ['publish', 'Put it somewhere', 'website html img powerpoint lms course email video embed'],
  ['care', 'Motion that is kind', 'accessibility flash seizure reduced motion wcag alt'],
  ['help', 'When it goes wrong', 'troubleshooting bug problem fix'],
] as const;

export type ChapterId = (typeof CHAPTERS)[number][0];

interface MoveNote {
  /** Completes "make it …". */
  verb: string;
  /** Words around the main number: "hop 14 px high". */
  say?: readonly [before: string, key: string, after: string];
  use: string;
  tip?: string;
}

export const MOVES: Record<string, MoveNote> = {
  beating: { verb: 'beat', say: ['up to', 'amplitude', 'its size'], use: 'The strongest way to say “look here” without moving anything away from its place. One strong beat, then its echo.' },
  pulse: { verb: 'pulse', say: ['by', 'amount', ''], use: 'A sharp kick, twice per cycle. Good on speakers, signals, alerts, a button in a screenshot.' },
  breath: { verb: 'breathe', say: ['by', 'amount', ''], use: 'The quiet one. Use it when something must feel alive while people read the text beside it.', tip: 'Under 0.05, most people feel it more than they see it.' },
  squeeze: { verb: 'wobble', say: ['by', 'amount', ''], use: 'Squashes one way, then the other. For soft things: jelly, cells, balloons, characters.', tip: 'Put the origin at the bottom so it stays on the table.' },
  tremble: { verb: 'tremble', say: ['by', 'intensity', ''], use: 'Something is about to happen, or is under stress: an alarm, an engine, a boiling pot.', tip: 'Keep it short with Repeat. A permanent tremble is tiring to sit next to.' },
  swim: { verb: 'swim', say: ['at', 'intensity', 'strength'], use: 'A loose drift with a little turn. Fish, clouds, smoke, leaves, molecules in water.' },
  skew: { verb: 'lean', say: ['by', 'skewAmount', ''], use: 'Leans one way, then the other. Flags, sails, tall grass, curtains.', tip: 'Set the origin on the edge that is attached.' },
  'flip-horizontal': { verb: 'flip', use: 'Turns like a coin. The back is the same drawing in a mirror, so avoid it on text.' },
  spin: { verb: 'spin', use: 'A full turn. Smooth takes off and lands softly, Constant never stops: use Constant for wheels, gears and fans.' },
  clock: { verb: 'tick', say: ['in', 'steps', 'steps a turn'], use: 'Turns by jumps instead of gliding. Clock hands, dials, ratchets, step motors.', tip: 'Put the origin at the end of the hand, not in its middle.' },
  metronome: { verb: 'swing', say: ['by', 'angle', ''], use: 'Back and forth. With the origin at the top it is a pendulum, at the bottom a metronome.' },
  bounce: { verb: 'bounce', say: ['', 'height', 'high'], use: 'Goes up, falls and squashes on landing. The move people notice first, so give it to one thing only.' },
  'bounce-alt': { verb: 'hop', say: ['', 'height', 'high'], use: 'Bounce without the squash. Better for rigid things, icons and arrows.' },
  yoyo: { verb: 'yo-yo', say: ['over', 'distance', ''], use: 'Goes out, waits, comes back. For arrows that point, drawers, pistons, doors.' },
  bungee: { verb: 'bungee', say: ['over', 'distance', ''], use: 'Like Yo-yo, but it passes through its starting point and goes as far on the other side.' },
  'scroll-vertical': { verb: 'scroll', say: ['over', 'distance', ''], use: 'Travels one way, then jumps back to the start. For conveyor belts, rain, traffic, blood flow.', tip: 'Repeat the pattern in your drawing and set Distance to exactly one repeat: the jump becomes invisible.' },
  orbit: { verb: 'orbit', say: ['', 'diameter', 'wide'], use: 'Circles around its own spot in the drawing. Moons, electrons, insects.', tip: 'Draw the moon at the center of the planet, and Diameter does the rest.' },
  'offset-path': { verb: 'follow a path', use: 'Travels along any line you give it. See “Follow a path” for the whole story.' },
  fade: { verb: 'fade', say: ['down to', 'to', 'opacity'], use: 'Disappears. Turn on “Fade back in” for a loop without a jump.' },
  blink: { verb: 'blink', say: ['down to', 'to', 'opacity'], use: 'On, off, nothing between. For lamps and cursors.', tip: 'Never faster than three times per second. “Motion that is kind” explains why.' },
  blur: { verb: 'blur', say: ['by', 'blurAmount', ''], use: 'Loses focus and finds it again. Good for eyesight, microscopes, memories.', tip: 'Blur is heavy to draw. Keep it to small parts.' },
  boiled: { verb: 'boil', say: ['by', 'intensity', ''], use: 'Makes lines shiver as if each frame was redrawn by hand. Steam, heat, sketches.', tip: 'Heavy to draw on very large shapes.' },
  'stroke-dash': { verb: 'march', use: 'Dashes run along the outline. For flows, routes, circuits, selections.', tip: 'It needs an outline: give the shape a stroke first.' },
};

/** [keys, what it does]. Keys use the editor's own notation. */
export const SHORTCUTS: readonly { group: string; keys: readonly (readonly [string, string])[] }[] = [
  { group: 'Tools', keys: [['v', 'Select'], ['h', 'Hand'], ['p', 'Pen'], ['r', 'Rectangle'], ['o', 'Ellipse'], ['l', 'Line'], ['t', 'Text'], ['i', 'Add an image']] },
  { group: 'File', keys: [['mod+o', 'Open or add files'], ['mod+s', 'Export the SVG'], ['mod+e', 'Export the SVG'], ['mod+z', 'Undo'], ['mod+shift+z', 'Redo'], ['mod+y', 'Redo']] },
  { group: 'Play and look', keys: [['space', 'Play or stop'], ['shift+space', 'Play or stop'], ['mod+=', 'Zoom in'], ['mod+-', 'Zoom out'], ['mod+0', 'Zoom to 100%'], ['shift+0', 'Zoom to 100%'], ['shift+1', 'Fit the artboard'], ['shift+2', 'Zoom to the selection'], ['[', 'Layers panel'], [']', 'Inspector panel'], ['mod+\\', 'Hide every panel']] },
  { group: 'Selection', keys: [['mod+a', 'Select all'], ['escape', 'Stop, step out, deselect'], ['mod+c', 'Copy'], ['mod+x', 'Cut'], ['mod+v', 'Paste'], ['mod+d', 'Duplicate'], ['delete', 'Delete'], ['arrows', 'Nudge by 1'], ['shift+arrows', 'Nudge by 10'], ['mod+shift+h', 'Hide or show']] },
  { group: 'Arrange', keys: [['mod+g', 'Group'], ['mod+shift+g', 'Ungroup'], ['mod+]', 'Bring forward'], ['mod+shift+]', 'Bring to front'], ['mod+[', 'Send backward'], ['mod+shift+[', 'Send to back'], ['mod+7', 'Make clipping mask'], ['mod+alt+7', 'Release clipping mask']] },
  { group: 'Align', keys: [['alt+a', 'Align left'], ['alt+d', 'Align right'], ['alt+h', 'Align centers across'], ['alt+w', 'Align top'], ['alt+s', 'Align bottom'], ['alt+v', 'Align centers down']] },
];

/** [id, question, answer]. */
export const FIXES: readonly (readonly [string, string, string])[] = [
  ['one-piece', 'I can only select the whole drawing', 'The parts are not separate in the file. Double-click to step inside a group first. If there is nothing inside, the drawing is one merged shape or a picture saved as SVG: go back to the app that made it, keep the parts as separate groups, and export again.'],
  ['still', 'My file does not move in another app', 'The animation plays in web browsers. Most other programs, such as slides, documents and image viewers, show the first frame only. Drop the file on a browser window: if it moves there, the file is fine.'],
  ['wrong-pivot', 'It turns around the wrong point', 'Open the move and look at Origin. Choose one of the nine points, or drag the target on the canvas to the hinge, the shoulder or the axle.'],
  ['jump', 'The loop jumps', 'Fade and Scroll end somewhere other than where they began. Turn on “Fade back in” for Fade. For Scroll, set Distance to one repeat of the pattern in your drawing.'],
  ['ants', 'Marching ants shows nothing', 'The move animates the outline. Give the shape a stroke in the Design tab, at least 2 or 3 px wide.'],
  ['path-nothing', 'Follow path does nothing', 'It has no path yet. In its settings, paste path data or copy the shape of a path that is in the drawing.'],
  ['lost', 'I closed the tab and lost my work', 'There is no automatic save, because nothing is stored on a server or in your browser. The browser warns you before closing a drawing with unsaved changes. Export often: the exported SVG is also your project file.'],
  ['reopen', 'I reopened my file and the moves are not editable', 'Another program rewrote it. Optimizers and drawing apps often remove the note where the editor keeps its settings. Keep the file you exported from here as the original, and optimize a copy.'],
  ['removed', 'It says something was removed when I opened my file', 'Scripts, event handlers, embedded web pages and unsafe links are taken out of every file you open. The drawing itself is kept.'],
  ['old', 'I have projects from the previous version', 'Open them the usual way. Both the exported SVG files and the .svganim projects are converted, and their animations stay editable.'],
  ['heavy', 'The exported file is very large', 'Look for embedded pictures: a photo inside an SVG weighs as much as the photo, plus a third. Resize it before you add it. Embedded fonts also count, once per style you use.'],
  ['font', 'The text looks different on another computer', 'Fonts from the Google list are embedded in the export and travel with it. Fonts of your own computer (Arial, Georgia and so on) are only named, so another device may replace them.'],
  ['trigger', 'Can it start on a click or on hover?', 'Not today. A drawing starts as soon as it is displayed. Use Delay to make a part wait and Repeat to make it stop.'],
  ['video', 'Can I export a video or a GIF?', 'A video, yes: press Export, choose Video, and set how long it lasts. “One clean loop” finds the length at which every move is back at its start, so the video repeats without a jump. Video has no transparency, so choose the background color too. GIF is not available.'],
];

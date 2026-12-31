import { render } from 'preact';
import '@/styles/app.css';
import '../tokens.css';
import './editor.css';
import { importFiles } from '@/app/actions';
import { hasAnimations, togglePlay } from '@/app/animation';
import { doc } from '@/state/editor';
import { takeHandoff } from '../handoff';
import { count } from '../site/analytics';
import { GymApp } from './GymApp';

render(<GymApp />, document.getElementById('app')!);

// The question is asked on the other pages; the editor only follows the answer.
count();

// A drawing brought from the home page opens at once, already moving.
const file = takeHandoff();
if (file) {
  void importFiles([file]).then(() => {
    // Two frames: the canvas mounts, then fits the drawing.
    if (!doc.isEmpty && hasAnimations()) requestAnimationFrame(() => requestAnimationFrame(() => togglePlay(true)));
  });
}

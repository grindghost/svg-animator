import { render } from 'preact';
import '@/styles/app.css';
import '../tokens.css';
import './editor.css';
import { importFiles } from '@/app/actions';
import { hasAnimations, togglePlay } from '@/app/animation';
import { doc } from '@/state/editor';
import { takeHandoff } from '../handoff';
import { GymApp } from './GymApp';

render(<GymApp />, document.getElementById('app')!);

// A drawing brought from the home page opens at once, already moving.
const file = takeHandoff();
if (file) {
  void importFiles([file]).then(() => {
    // Two frames: the canvas mounts, then fits the drawing.
    if (!doc.isEmpty && hasAnimations()) requestAnimationFrame(() => requestAnimationFrame(() => togglePlay(true)));
  });
}

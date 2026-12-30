import { activeTool, TOOLS } from '@/state/editor';
import { Icon } from './Icon';
import { pickImages } from '../actions';

export function Toolbar() {
  return (
    <nav class="toolbar floating" aria-label="Tools">
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          class="icon-btn tool-btn"
          aria-pressed={activeTool.value === tool.id}
          title={tool.id === 'image' ? `Add an image (${tool.key.toUpperCase()})` : `${tool.label} (${tool.key.toUpperCase()})`}
          onClick={() => (tool.id === 'image' ? pickImages() : (activeTool.value = tool.id))}
        >
          <Icon name={tool.id} size={20} />
        </button>
      ))}
    </nav>
  );
}

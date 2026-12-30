import { activeTool, TOOLS } from '@/state/editor';
import { Icon } from './Icon';

export function Toolbar() {
  return (
    <nav class="toolbar floating" aria-label="Tools">
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          class="icon-btn tool-btn"
          aria-pressed={activeTool.value === tool.id}
          title={`${tool.label} (${tool.key.toUpperCase()})`}
          onClick={() => (activeTool.value = tool.id)}
        >
          <Icon name={tool.id} size={20} />
        </button>
      ))}
    </nav>
  );
}

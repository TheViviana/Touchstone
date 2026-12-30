/**
 * 图谱分析：当前笔记居中，一圈是直接关联，二圈是二度关联。
 * 坐标由 kernel 算好（0–100），这里只做 SVG 绘制与点击跳转。
 */
import type { LocalGraph } from '@kernel';
import { useT } from '../i18n/locale-context';

export interface LocalGraphPanelProps {
  graph: LocalGraph;
  onOpenNote: (noteId: string) => void;
}

const RADIUS: Record<0 | 1 | 2, number> = { 0: 4.4, 1: 3.1, 2: 2.3 };

function shortTitle(title: string): string {
  return title.length <= 6 ? title : `${title.slice(0, 5)}…`;
}

export function LocalGraphPanel({ graph, onOpenNote }: LocalGraphPanelProps) {
  const t = useT();
  const direct = graph.nodes.filter((node) => node.ring === 1).length;
  const second = graph.nodes.filter((node) => node.ring === 2).length;

  if (graph.nodes.length <= 1) {
    return <p className="rail-empty">{t('knowledge.graph.empty')}</p>;
  }

  const byId = new Map(graph.nodes.map((node) => [node.id, node]));

  return (
    <div className="graph">
      <svg
        className="graph__canvas"
        viewBox="0 0 100 100"
        role="img"
        aria-label={t('knowledge.graph.canvasAria')}
      >
        {graph.edges.map((edge) => {
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) return null;
          return (
            <line
              key={`${edge.from}-${edge.to}`}
              className="graph__edge"
              data-ring={Math.max(from.ring, to.ring)}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
            />
          );
        })}
        {graph.nodes.map((node) => {
          const center = node.ring === 0;
          return (
            <g
              key={node.id}
              className={`graph__node${center ? ' graph__node--center' : ''}`}
              data-ring={node.ring}
              role={center ? 'img' : 'button'}
              aria-label={
                center
                  ? t('knowledge.graph.currentNoteAria', { title: node.title })
                  : t('knowledge.graph.openNoteAria', { title: node.title })
              }
              tabIndex={center ? undefined : 0}
              onClick={() => {
                if (!center) onOpenNote(node.id);
              }}
              onKeyDown={(event) => {
                if (center) return;
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onOpenNote(node.id);
              }}
            >
              <title>{node.title}</title>
              <circle cx={node.x} cy={node.y} r={RADIUS[node.ring]} />
              {node.ring < 2 && (
                <text x={node.x} y={node.y + RADIUS[node.ring] + 4.6} textAnchor="middle">
                  {shortTitle(node.title)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="graph__legend">{t('knowledge.graph.legend', { direct, second })}</p>
    </div>
  );
}

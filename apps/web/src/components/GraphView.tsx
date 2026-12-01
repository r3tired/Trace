import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import { Globe2, Network, Server } from 'lucide-react';
import { useMemo } from 'react';
import type { EntityRecord, RelationRecord } from '@trace/storage';
import {
  entityTypeLabel,
  getEntityVisualType,
  type EntityVisualType,
} from '../lib/entity-view.js';

interface EntityNodeData extends Record<string, unknown> {
  readonly entity: EntityRecord;
  readonly visualType: EntityVisualType;
}

type EntityFlowNode = Node<EntityNodeData, 'entity'>;

function EntityNode({
  data,
  selected,
}: NodeProps<EntityFlowNode>): React.JSX.Element {
  const Icon =
    data.visualType === 'ip'
      ? Network
      : data.visualType === 'nameserver'
        ? Server
        : Globe2;

  return (
    <div
      className={`flow-node flow-node--${data.visualType} ${
        selected ? 'flow-node--selected' : ''
      }`}
      aria-label={`${entityTypeLabel(data.visualType)} ${data.entity.value}`}
    >
      <Handle position={Position.Left} type="target" />
      <span className="flow-node-icon" aria-hidden="true">
        <Icon size={15} strokeWidth={1.8} />
      </span>
      <span className="flow-node-copy">
        <span className="flow-node-type">
          {entityTypeLabel(data.visualType)}
        </span>
        <span className="flow-node-value">{data.entity.value}</span>
      </span>
      <Handle position={Position.Right} type="source" />
    </div>
  );
}

const nodeTypes: NodeTypes = { entity: EntityNode };

interface GraphViewProps {
  readonly entities: EntityRecord[];
  readonly relations: RelationRecord[];
  readonly selectedEntityId: string | null;
  readonly onSelect: (entityId: string) => void;
}

function columnFor(type: EntityVisualType): number {
  switch (type) {
    case 'domain':
      return 0;
    case 'nameserver':
      return 1;
    case 'ip':
      return 2;
    case 'other':
      return 1;
  }
}

export function GraphView({
  entities,
  relations,
  selectedEntityId,
  onSelect,
}: GraphViewProps): React.JSX.Element {
  const { nodes, edges } = useMemo(() => {
    const rowByColumn = [0, 0, 0];
    const entityIds = new Set(entities.map((entity) => entity.id));
    const nodes: EntityFlowNode[] = entities.map((entity) => {
      const visualType = getEntityVisualType(entity, relations);
      const column = columnFor(visualType);
      const row = rowByColumn[column] ?? 0;
      rowByColumn[column] = row + 1;
      return {
        id: entity.id,
        type: 'entity',
        position: { x: 70 + column * 300, y: 58 + row * 128 },
        selected: entity.id === selectedEntityId,
        data: { entity, visualType },
      };
    });
    const edges: Edge[] = relations
      .filter(
        (relation) =>
          entityIds.has(relation.from) && entityIds.has(relation.to),
      )
      .map((relation) => ({
        id: `${relation.from}-${relation.to}-${relation.kind}-${relation.source}`,
        source: relation.from,
        target: relation.to,
        label: relation.kind,
        type: 'smoothstep',
        style: { stroke: 'var(--trace-border-strong)', strokeWidth: 1.5 },
        labelStyle: {
          fill: 'var(--trace-muted)',
          fontFamily: 'var(--font-code)',
          fontSize: 11,
        },
        labelBgStyle: { fill: 'var(--trace-panel)' },
      }));
    return { nodes, edges };
  }, [entities, relations, selectedEntityId]);

  return (
    <div className="graph-canvas">
      {nodes.length === 0 ? (
        <div className="graph-empty">
          <Network size={28} strokeWidth={1.4} />
          <p>No graph data yet</p>
          <span>Investigate a public target to discover related entities.</span>
        </div>
      ) : (
        <ReactFlow<EntityFlowNode>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.25}
          maxZoom={1.6}
          nodesConnectable={false}
          onNodeClick={(_event, node) => onSelect(node.id)}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            color="var(--trace-border)"
            gap={20}
            size={1}
            variant={BackgroundVariant.Dots}
          />
          <Controls showInteractive={false} />
        </ReactFlow>
      )}
    </div>
  );
}

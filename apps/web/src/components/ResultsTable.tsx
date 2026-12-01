import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import type { EntityRecord, RelationRecord } from '@trace/storage';
import { entityTypeLabel, getEntityVisualType } from '../lib/entity-view.js';
import { Badge } from './ui.js';

interface ResultsTableProps {
  readonly entities: EntityRecord[];
  readonly relations: RelationRecord[];
  readonly selectedEntityId: string | null;
  readonly onSelect: (entity: EntityRecord) => void;
}

export function ResultsTable({
  entities,
  relations,
  selectedEntityId,
  onSelect,
}: ResultsTableProps): React.JSX.Element {
  const columns: ColumnDef<EntityRecord>[] = [
    {
      id: 'type',
      header: 'Type',
      cell: ({ row }) => {
        const type = getEntityVisualType(row.original, relations);
        return (
          <Badge variant={type === 'other' ? 'default' : type}>
            <span className={`entity-shape entity-shape--${type}`} />
            {entityTypeLabel(type)}
          </Badge>
        );
      },
    },
    {
      accessorKey: 'value',
      header: 'Entity',
      cell: ({ getValue }) => (
        <span className="mono-text table-entity-value">
          {String(getValue())}
        </span>
      ),
    },
    {
      id: 'metadata',
      header: 'Metadata',
      cell: ({ row }) => (
        <span className="table-muted">
          {Object.keys(row.original.meta ?? {}).length} fields
        </span>
      ),
    },
  ];
  const table = useReactTable({
    data: entities,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (entity) => entity.id,
  });

  return (
    <div className="table-scroll">
      <table className="results-table">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th key={header.id} scope="col">
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              aria-selected={row.original.id === selectedEntityId}
              className={`results-row ${
                row.original.id === selectedEntityId ? 'selected-row' : ''
              }`}
              key={row.id}
              onClick={() => onSelect(row.original)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(row.original);
                }
              }}
              style={{
                animationDelay:
                  entities.length <= 500
                    ? `${Math.min(row.index, 10) * 30}ms`
                    : '0ms',
              }}
              tabIndex={0}
            >
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {entities.length === 0 ? (
        <div className="empty-table">
          <span className="empty-table-icon">–</span>
          <p>No entities in this case</p>
          <span>Investigate a public target to collect evidence.</span>
        </div>
      ) : null}
    </div>
  );
}

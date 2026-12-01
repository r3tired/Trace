import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import type { EntityRecord } from '@trace/storage';

const columns: ColumnDef<EntityRecord>[] = [
  {
    accessorKey: 'type',
    header: 'Type',
    cell: ({ getValue }) => (
      <span className="type-pill">{String(getValue())}</span>
    ),
  },
  {
    accessorKey: 'value',
    header: 'Entity',
    cell: ({ getValue }) => (
      <span className="entity-value">{String(getValue())}</span>
    ),
  },
  {
    id: 'metadata',
    header: 'Metadata',
    cell: ({ row }) => (
      <span className="muted-copy">
        {Object.keys(row.original.meta ?? {}).length} fields
      </span>
    ),
  },
];

interface ResultsTableProps {
  readonly entities: EntityRecord[];
  readonly selectedEntityId: string | null;
  readonly onSelect: (entity: EntityRecord) => void;
}

export function ResultsTable({
  entities,
  selectedEntityId,
  onSelect,
}: ResultsTableProps): React.JSX.Element {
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
              className={
                row.original.id === selectedEntityId ? 'selected-row' : ''
              }
              key={row.id}
              onClick={() => onSelect(row.original)}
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
          <span className="empty-icon">◎</span>
          <p>No entities yet</p>
          <span>Search for a target to build this case graph.</span>
        </div>
      ) : null}
    </div>
  );
}

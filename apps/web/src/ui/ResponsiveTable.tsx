import { useSyncExternalStore, type ReactNode } from 'react';
import { EmptyState } from './parts.tsx';

export interface TableColumn {
  key: string;
  header: string;
  /** The first column of a row: a `<th scope="row">` in the table, the card title on a phone. */
  rowHeader?: boolean;
}

/** At or under this width a table becomes a list of cards. */
export const CARDS_QUERY = '(max-width: 600px)';

const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(CARDS_QUERY) : null);

export function useCards(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const m = media();
      m?.addEventListener('change', notify);
      return () => m?.removeEventListener('change', notify);
    },
    () => media()?.matches ?? false,
    () => false,
  );
}

/**
 * ISK-148: a table on a desktop, a list of cards on a phone (the column heads become labels in each card).
 * `rows` hold the cell content by column key; no rows = an empty state with `empty` as its title.
 */
export function ResponsiveTable({ label, columns, rows, empty }: { label: string; columns: readonly TableColumn[]; rows: readonly Record<string, ReactNode>[]; empty: string }) {
  const cards = useCards();
  if (rows.length === 0) return <EmptyState title={empty} />;
  if (cards) {
    return (
      <ul className="rtable-cards" aria-label={label}>
        {rows.map((row, i) => (
          <li key={i} className="rtable-card">
            <dl>
              {columns.map((c) => (
                <div key={c.key} className={c.rowHeader ? 'rtable-card__title' : undefined}>
                  <dt>{c.header}</dt>
                  <dd>{row[c.key]}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <table className="rtable" aria-label={label}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.key} scope="col">
              {c.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {columns.map((c) => (c.rowHeader ? <th key={c.key} scope="row">{row[c.key]}</th> : <td key={c.key} data-label={c.header}>{row[c.key]}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

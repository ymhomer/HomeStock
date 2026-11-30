import { useState, type FormEvent, type ReactNode } from 'react';
import { bulkIssues, bulkMatches, itemCategories, type BulkRow, type Item } from './inventory';

type Draft = Omit<BulkRow, 'quantity'> & { id: string; quantity: string };
const makeRow = (): Draft => ({ id: crypto.randomUUID(), name: '', quantity: '1', category: 'General', decision: '' });

export function BulkAdd({ items, location, locationLabel, onSave, onCancel, busy }: {
  items: Item[]; location: (onSelect: () => void) => ReactNode; locationLabel: (id: string | null) => string; onSave: (rows: BulkRow[], space: string | null) => Promise<void>;
  onCancel: () => void; busy: boolean;
}) {
  const [drafts, setDrafts] = useState(() => [makeRow()]);
  const [attempted, setAttempted] = useState(false);
  const [review, setReview] = useState<{ space: string | null }>();
  const [error, setError] = useState('');
  const rows = drafts.map(({ name, quantity, category, decision }) => ({ name, quantity: Number(quantity), category, decision }));
  const issues = bulkIssues(rows, items);

  function revise(next: Draft[]) {
    setDrafts(next);
    setReview(undefined);
    setError('');
  }
  function edit(index: number, changes: Partial<Draft>) {
    revise(drafts.map((draft, position) => position === index ? { ...draft, ...changes } : draft));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const space = String(new FormData(event.currentTarget).get('space') ?? '') || null;
    setAttempted(true);
    setError('');
    if (issues.some((row) => Object.values(row).some(Boolean))) {
      setReview(undefined);
      setError('Review the highlighted rows. Nothing has been saved.');
      return;
    }
    if (!review || review.space !== space) {
      setReview({ space });
      return;
    }
    try {
      await onSave(rows, space);
    } catch (failure) {
      setReview(undefined);
      setError(failure instanceof Error ? failure.message : 'Could not save the batch.');
    }
  }

  return <form className="location-form" aria-labelledby="dialog-title" noValidate onSubmit={(event) => void submit(event)}>
    <div className="location-fields">
      {location(() => setReview(undefined))}
      {drafts.map((draft, index) => {
        const issue = attempted ? issues[index] : undefined;
        const matches = bulkMatches(items, draft.name);
        const repeated = Boolean(draft.name.trim()) && drafts.some((row) =>
          row.id !== draft.id && row.name.trim().toLowerCase() === draft.name.trim().toLowerCase());
        return <fieldset className="bulk-row" key={draft.id} disabled={busy}>
          <legend>Item {index + 1}</legend>
          <label>Item name<input name={`name-${draft.id}`} maxLength={120} required value={draft.name}
            aria-invalid={issue?.name ? true : undefined} aria-describedby={issue?.name ? `name-error-${draft.id}` : undefined}
            onChange={(event) => edit(index, { name: event.target.value, decision: '' })} /></label>
          {issue?.name && <p id={`name-error-${draft.id}`} className="error">{issue.name}</p>}
          <div className="shelf-duration">
            <label>Quantity<input name={`qty-${draft.id}`} type="number" min={1} step={1} required value={draft.quantity}
              aria-invalid={issue?.quantity ? true : undefined} aria-describedby={issue?.quantity ? `qty-error-${draft.id}` : undefined}
              onChange={(event) => edit(index, { quantity: event.target.value })} /></label>
            {!draft.decision.startsWith('item:') && <label>Category<select name={`category-${draft.id}`} value={draft.category}
              onChange={(event) => edit(index, { category: event.target.value })}>
              {itemCategories.map((category) => <option key={category}>{category}</option>)}
            </select></label>}
          </div>
          {issue?.quantity && <p id={`qty-error-${draft.id}`} className="error">{issue.quantity}</p>}
          {(matches.length > 0 || repeated || draft.decision !== '') && <label>Duplicate decision
            <select name={`decision-${draft.id}`} value={draft.decision}
              aria-invalid={issue?.decision ? true : undefined} aria-describedby={issue?.decision ? `decision-error-${draft.id}` : undefined}
              onChange={(event) => edit(index, { decision: event.target.value })}>
              <option value="">Choose an action</option>
              {matches.map((item) => <option key={item.id} value={`item:${item.id}`}>Restock {item.name} · {item.details?.category ?? 'General'}</option>)}
              <option value="new">Create a separate item</option>
            </select>
          </label>}
          {issue?.decision && <p id={`decision-error-${draft.id}`} className="error">{issue.decision}</p>}
          {drafts.length > 1 && <button type="button" onClick={() => revise(drafts.filter((row) => row.id !== draft.id))}>Remove item {index + 1}</button>}
        </fieldset>;
      })}
      <button type="button" disabled={busy || drafts.length >= 50} onClick={() => revise([...drafts, makeRow()])}>Add row</button>
      {review && <p role="status">{rows.filter((row) => !row.decision.startsWith('item:')).length} new · {rows.filter((row) => row.decision.startsWith('item:')).length} restock · {locationLabel(review.space)}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
    <div className="actions form-footer">
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : review ? 'Save batch' : 'Review batch'}</button>
    </div>
  </form>;
}

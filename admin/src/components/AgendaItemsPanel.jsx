import { useEffect, useState } from 'react';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

export default function AgendaItemsPanel({ eventId }) {
  const notify = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listAgendaItems(eventId)
      .then((result) => !cancelled && setItems(result))
      .catch((err) => !cancelled && notify(err.message || 'Could not load agenda items.', 'error'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAdd(e) {
    e.preventDefault();
    if (!draft.trim()) return;
    setAdding(true);
    try {
      const item = await api.addAgendaItem(eventId, { text: draft.trim(), sortOrder: items.length });
      setItems((prev) => [...prev, item]);
      setDraft('');
    } catch (err) {
      notify(err.message || 'Could not add that agenda item.', 'error');
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(id) {
    try {
      await api.deleteAgendaItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (err) {
      notify(err.message || 'Could not remove that agenda item.', 'error');
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {loading ? (
        <p className="text-xs text-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted">No agenda items yet.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-2 text-sm text-ink">
              <span className="shrink-0 text-xs text-muted">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{item.text}</span>
              <button type="button" onClick={() => handleRemove(item.id)} aria-label="Remove agenda item" className="shrink-0 text-muted transition hover:text-danger">
                &times;
              </button>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add an agenda item…"
          className="flex-1 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || adding}
          className="shrink-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-xs font-semibold text-ink transition hover:bg-[rgba(255,255,255,0.1)] disabled:opacity-50"
        >
          Add
        </button>
      </form>
    </div>
  );
}

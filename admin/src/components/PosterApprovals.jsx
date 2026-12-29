import { useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import { useToast } from './ToastProvider.jsx';

function todayDateString() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const STATUS_STYLES = {
  pending: 'bg-[rgba(250,204,21,0.15)] text-[#facc15]',
  approved: 'bg-[rgba(52,211,153,0.15)] text-[#34d399]',
  skipped: 'bg-[rgba(148,163,184,0.15)] text-muted',
  failed: 'bg-[rgba(224,82,82,0.15)] text-[var(--color-danger)]',
};

const ACTIONS = [
  { key: 'approve', label: 'Approve', fn: api.approveDigestEntry },
  { key: 'skip', label: 'Skip', fn: api.skipDigestEntry },
  { key: 'regenerate', label: 'Regenerate', fn: api.regenerateDigestEntry },
];

const DELETE_ACTION = { key: 'delete', label: 'Delete', fn: api.deleteDigestEntry };

export default function PosterApprovals({ actor }) {
  const notify = useToast();
  const [date, setDate] = useState(todayDateString());
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actingOn, setActingOn] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(null);

  const load = useCallback(
    async (d) => {
      setLoading(true);
      try {
        setEntries(await api.getDigest(d));
      } catch (err) {
        notify(err.message || 'Could not load the digest.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    load(date);
  }, [date, load]);

  async function handleAction(employeeId, action) {
    setActingOn(employeeId);
    const name = entries.find((e) => e.employeeId === employeeId)?.employeeName ?? 'Poster';
    try {
      const result = await action.fn(date, employeeId, actor || 'Dashboard Admin');
      if (action.key === 'approve') {
        if (result?.deliveryError) {
          notify(`${name}: approved, but email wasn't sent — ${result.deliveryError}`, 'error');
        } else {
          const failed = (result?.deliveries ?? []).find((d) => d.status === 'failed');
          if (failed) {
            notify(`${name}: approved, but email failed — ${failed.error}`, 'error');
          } else {
            notify(`${name}: approved and emailed.`);
          }
        }
      } else {
        notify(`${name}: ${action.label.toLowerCase()}d.`);
      }
      await load(date);
    } catch (err) {
      notify(err.message || `Could not ${action.label.toLowerCase()} this poster.`, 'error');
    } finally {
      setActingOn(null);
    }
  }

  async function confirmDelete() {
    const employeeId = confirmingDelete;
    setConfirmingDelete(null);
    await handleAction(employeeId, DELETE_ACTION);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-card flex flex-wrap items-center gap-4 p-5">
        <div>
          <h3 className="text-base font-semibold text-ink">Poster approvals</h3>
          <p className="text-sm text-muted">Review, approve, skip, or regenerate today's posters before delivery.</p>
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted">
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-border bg-[rgba(255,255,255,0.05)] px-3 py-1.5 text-sm text-ink outline-none"
          />
        </label>
      </div>

      {loading ? (
        <div className="glass-card p-10 text-center text-sm text-muted">Loading...</div>
      ) : entries.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-muted">No posters generated for this date.</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {entries.map((entry) => (
            <div key={entry.employeeId} className="glass-card glass-card--interactive flex flex-col overflow-hidden">
              {entry.posterPath ? (
                <img
                  src={`/posters/${encodeURIComponent(date)}/${encodeURIComponent(entry.employeeId)}.png`}
                  alt={entry.employeeName}
                  className="aspect-square w-full object-cover"
                />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center bg-[rgba(255,255,255,0.03)] text-sm text-muted">
                  No poster
                </div>
              )}
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div>
                  <p className="font-semibold text-ink">{entry.employeeName}</p>
                  {entry.department ? <p className="text-xs text-muted">{entry.department}</p> : null}
                </div>
                <span
                  className={`inline-block w-fit rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                    STATUS_STYLES[entry.status] ?? 'bg-[rgba(255,255,255,0.08)] text-muted'
                  }`}
                >
                  {entry.status}
                </span>
                {entry.error ? <p className="text-xs text-[var(--color-danger)]">{entry.error}</p> : null}
                {(entry.deliveries ?? []).map((d, i) => (
                  <p key={i} className={`text-xs ${d.status === 'failed' ? 'font-semibold text-[var(--color-danger)]' : 'text-[#34d399]'}`}>
                    {d.channel}: {d.status}
                    {d.error ? ` — ${d.error}` : ''}
                  </p>
                ))}
                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  {ACTIONS.map((action) => (
                    <button
                      key={action.key}
                      type="button"
                      disabled={actingOn === entry.employeeId}
                      onClick={() => handleAction(entry.employeeId, action)}
                      className="flex-1 rounded-lg border border-border px-2 py-1.5 text-xs font-medium text-ink transition hover:bg-[rgba(255,255,255,0.06)] disabled:opacity-50"
                    >
                      {action.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={actingOn === entry.employeeId}
                    onClick={() => setConfirmingDelete(entry.employeeId)}
                    className="flex-1 rounded-lg border border-[rgba(224,82,82,0.4)] px-2 py-1.5 text-xs font-medium text-[var(--color-danger)] transition hover:bg-[rgba(224,82,82,0.12)] disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmingDelete ? (
        <ConfirmDialog
          title="Delete this poster entry?"
          description="This removes it from the approvals list. The employee record and poster image file aren't affected."
          confirmLabel="Delete"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setConfirmingDelete(null)}
        />
      ) : null}
    </div>
  );
}

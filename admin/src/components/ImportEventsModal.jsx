import { useRef, useState } from 'react';
import Spinner from './Spinner.jsx';
import * as api from '../lib/api.js';

/** Mirrors ImportEmployeesModal.jsx -- same upload/result flow, CSV only (per the request), against /api/events/import. */
export default function ImportEventsModal({ onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  async function handleImport() {
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      const outcome = await api.importEvents(file);
      setResult(outcome);
      if (outcome.created.length > 0) onImported();
    } catch (err) {
      setError(err.message || 'Import failed. Please try again.');
    } finally {
      setImporting(false);
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="import-events-title" className="glass-panel max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="import-events-title" className="text-lg font-semibold text-ink">
            Import events
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <p className="mb-3 text-sm text-muted">
          Upload a .csv file with columns: <strong>name</strong>, <strong>category</strong>, <strong>eventDate</strong>, <strong>eventTime</strong>,{' '}
          <strong>endDate</strong>, <strong>endTime</strong>, <strong>location</strong>, <strong>description</strong>, <strong>priority</strong>,{' '}
          <strong>status</strong>, <strong>isAllDay</strong>. Only <strong>name</strong>, <strong>category</strong>, and <strong>eventDate</strong> are
          required. Attendees, reminders, and recurrence aren't importable this way -- add those afterward via Edit.
        </p>
        <a href="/api/events/import/template" className="mb-4 inline-block text-sm font-medium text-indigo-600 underline decoration-dotted hover:text-indigo-700">
          Download a blank template
        </a>

        {!result ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
            {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={!file || importing}
                className="rainbow-btn flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {importing ? <Spinner size={14} /> : null}
                {importing ? 'Importing…' : 'Import'}
              </button>
            </div>
          </>
        ) : (
          <div>
            <p className="text-sm text-ink">
              <span className="font-semibold text-emerald-600">{result.created.length} added</span>
              {result.failed.length > 0 ? (
                <>
                  {', '}
                  <span className="font-semibold text-danger">{result.failed.length} skipped</span>
                </>
              ) : null}
            </p>
            {result.failed.length > 0 ? (
              <ul className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-border bg-[rgba(255,255,255,0.05)] p-3 text-xs text-ink">
                {result.failed.map((f) => (
                  <li key={f.row} className="border-b border-border/60 py-1.5 last:border-0">
                    Row {f.row}: {f.errors.join('; ')}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={reset} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
                Import another file
              </button>
              <button type="button" onClick={onClose} className="rainbow-btn rounded-xl px-4 py-2 text-sm font-semibold text-white">
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

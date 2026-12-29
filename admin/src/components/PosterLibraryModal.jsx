import { useRef, useState } from 'react';
import ConfirmDialog from './ConfirmDialog.jsx';
import Spinner from './Spinner.jsx';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

export default function PosterLibraryModal({ templates, onRefresh, onClose }) {
  const notify = useToast();
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const fileInputRef = useRef(null);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      await api.createPosterTemplate(name.trim() || file.name, file);
      notify('Poster added to the library.');
      setName('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not upload that poster.', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSetDefault(id) {
    try {
      await api.setDefaultPosterTemplate(id);
      notify('Default poster updated.');
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not set the default poster.', 'error');
    }
  }

  async function handleDelete(id) {
    try {
      await api.deletePosterTemplate(id);
      notify('Poster removed.');
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not remove that poster.', 'error');
    } finally {
      setPendingDeleteId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-title"
        className="glass-panel max-h-[90vh] w-full max-w-2xl overflow-x-hidden overflow-y-auto p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="library-title" className="text-lg font-semibold text-ink">
            Poster library
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <p className="mb-4 text-sm text-muted">
          Upload ready-made poster images here. The <strong>default</strong> is used for every employee unless a poster is chosen for
          them individually on their employee record.
        </p>

        <form onSubmit={handleUpload} className="mb-6 flex w-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-[rgba(255,255,255,0.04)] p-4 sm:flex-row sm:items-end">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. January birthdays"
              className="w-full min-w-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
              style={{ boxSizing: 'border-box' }}
            />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Image</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full min-w-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-1.5 text-sm text-ink outline-none"
              style={{ boxSizing: 'border-box' }}
            />
          </label>
          <button
            type="submit"
            disabled={!file || uploading}
            className="rainbow-btn flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {uploading ? <Spinner size={14} /> : null}
            {uploading ? 'Uploading…' : 'Add poster'}
          </button>
        </form>

        {templates.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No posters uploaded yet. Add one above.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 rounded-xl border border-border bg-[rgba(255,255,255,0.04)] p-3">
                <img src={t.imageUrl} alt={t.name} className="aspect-square w-full rounded-lg object-cover" />
                <p className="truncate text-sm font-medium text-ink" title={t.name}>
                  {t.name}
                </p>
                {t.isDefault ? (
                  <span className="w-fit rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">Default</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(t.id)}
                    className="w-fit text-xs font-medium text-indigo-600 underline decoration-dotted hover:text-indigo-700"
                  >
                    Set as default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(t.id)}
                  className="w-fit text-xs font-medium text-danger underline decoration-dotted hover:text-red-700"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pendingDeleteId ? (
        <ConfirmDialog
          title="Remove this poster?"
          description="Employees whose birthday poster overrides use this image will fall back to the library default."
          confirmLabel="Remove"
          danger
          onConfirm={() => handleDelete(pendingDeleteId)}
          onCancel={() => setPendingDeleteId(null)}
        />
      ) : null}
    </div>
  );
}

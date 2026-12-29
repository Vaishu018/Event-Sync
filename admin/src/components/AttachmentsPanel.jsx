import { useEffect, useRef, useState } from 'react';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

const MAX_BYTES = 10 * 1024 * 1024;

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AttachmentsPanel({ eventId }) {
  const notify = useToast();
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listAttachments(eventId)
      .then((result) => !cancelled && setAttachments(result))
      .catch((err) => !cancelled && notify(err.message || 'Could not load attachments.', 'error'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function uploadFile(file) {
    if (file.size > MAX_BYTES) {
      notify(`"${file.name}" is too large (max 10 MB).`, 'error');
      return;
    }
    setUploading(true);
    try {
      const attachment = await api.uploadAttachment(eventId, file);
      setAttachments((prev) => [...prev, attachment]);
    } catch (err) {
      notify(err.message || `Could not upload "${file.name}".`, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove(id) {
    try {
      await api.deleteAttachment(id);
      setAttachments((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      notify(err.message || 'Could not remove that attachment.', 'error');
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {loading ? (
        <p className="text-xs text-muted">Loading…</p>
      ) : (
        attachments.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-2 text-sm">
                {a.mimeType.startsWith('image/') ? (
                  <img src={a.url} alt="" className="h-8 w-8 shrink-0 rounded object-cover" />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[rgba(255,255,255,0.08)] text-xs">📄</span>
                )}
                <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-ink hover:underline">
                  {a.originalName}
                </a>
                <span className="shrink-0 text-xs text-muted">{formatSize(a.sizeBytes)}</span>
                <button type="button" onClick={() => handleRemove(a.id)} aria-label="Remove attachment" className="shrink-0 text-muted transition hover:text-danger">
                  &times;
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          Array.from(e.dataTransfer.files).forEach(uploadFile);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-center text-xs transition ${
          dragOver ? 'border-indigo-400 bg-[rgba(99,102,241,0.08)] text-ink' : 'border-border/60 text-muted hover:border-border'
        }`}
      >
        {uploading ? 'Uploading…' : 'Drag & drop a file here, or click to choose one (max 10 MB)'}
        <input
          ref={fileInputRef}
          type="file"
          onChange={(e) => {
            Array.from(e.target.files || []).forEach(uploadFile);
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>
    </div>
  );
}

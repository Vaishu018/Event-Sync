import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog.jsx';
import Spinner from './Spinner.jsx';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

const CATEGORIES = ['General', 'Birthday', 'Anniversary', 'Meeting', 'Company Event', 'Festival', 'Holiday', 'Custom Event'];
const PLACEHOLDERS = ['eventName', 'eventDate', 'eventTime', 'location', 'organizer', 'category', 'companyName'];

const emptyForm = { name: '', category: 'General', subject: '', body: '' };

export default function MessageTemplateLibraryModal({ templates, onRefresh, onClose }) {
  const notify = useToast();
  const [editingId, setEditingId] = useState(null); // null = creating a new one
  const [fields, setFields] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  function setField(name, value) {
    setFields((prev) => ({ ...prev, [name]: value }));
  }

  function startEdit(template) {
    setEditingId(template.id);
    setFields({ name: template.name, category: template.category, subject: template.subject, body: template.body });
  }

  function startNew() {
    setEditingId(null);
    setFields(emptyForm);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await api.updateEventMessageTemplate(editingId, fields);
        notify('Message template updated.');
      } else {
        await api.createEventMessageTemplate(fields);
        notify('Message template added.');
      }
      startNew();
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not save that template.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(id) {
    try {
      await api.duplicateEventMessageTemplate(id);
      notify('Template duplicated.');
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not duplicate that template.', 'error');
    }
  }

  async function handleDelete(id) {
    try {
      await api.deleteEventMessageTemplate(id);
      notify('Template removed.');
      if (editingId === id) startNew();
      await onRefresh();
    } catch (err) {
      notify(err.message || 'Could not remove that template.', 'error');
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
        aria-labelledby="message-template-title"
        className="glass-panel max-h-[90vh] w-full max-w-2xl overflow-x-hidden overflow-y-auto p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="message-template-title" className="text-lg font-semibold text-ink">
            Message templates
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <p className="mb-4 text-sm text-muted">
          Write reusable reminder text. Use <code className="rounded bg-[rgba(255,255,255,0.08)] px-1">{'{{placeholder}}'}</code> tokens --{' '}
          {PLACEHOLDERS.map((p, i) => (
            <span key={p}>
              <code className="rounded bg-[rgba(255,255,255,0.08)] px-1">{`{{${p}}}`}</code>
              {i < PLACEHOLDERS.length - 1 ? ', ' : ''}
            </span>
          ))}
          . An event with no template selected keeps using the built-in reminder format.
        </p>

        <form onSubmit={handleSubmit} className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-[rgba(255,255,255,0.04)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">{editingId ? 'Editing template' : 'New template'}</span>
            {editingId ? (
              <button type="button" onClick={startNew} className="text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
                Cancel edit / start new
              </button>
            ) : null}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs font-semibold text-muted">Name</span>
              <input
                type="text"
                value={fields.name}
                onChange={(e) => setField('name', e.target.value)}
                placeholder="e.g. Standard town hall reminder"
                required
                className="w-full min-w-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
              />
            </label>
            <label className="flex w-full flex-col gap-1 sm:w-48">
              <span className="text-xs font-semibold text-muted">Category</span>
              <select
                value={fields.category}
                onChange={(e) => setField('category', e.target.value)}
                className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Subject</span>
            <input
              type="text"
              value={fields.subject}
              onChange={(e) => setField('subject', e.target.value)}
              placeholder="Reminder: {{eventName}}"
              required
              className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Body</span>
            <textarea
              value={fields.body}
              onChange={(e) => setField('body', e.target.value)}
              rows={4}
              placeholder="Join us for {{eventName}} on {{eventDate}} at {{location}}."
              required
              className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="rainbow-btn flex w-fit items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Spinner size={14} /> : null}
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add template'}
          </button>
        </form>

        {templates.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No message templates yet. Add one above.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-[rgba(255,255,255,0.04)] p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{t.name}</p>
                  <p className="text-xs text-muted">{t.category}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs font-medium">
                  <button type="button" onClick={() => startEdit(t)} className="text-indigo-600 underline decoration-dotted hover:text-indigo-700">
                    Edit
                  </button>
                  <button type="button" onClick={() => handleDuplicate(t.id)} className="text-ink underline decoration-dotted hover:text-muted">
                    Duplicate
                  </button>
                  <button type="button" onClick={() => setPendingDeleteId(t.id)} className="text-danger underline decoration-dotted hover:text-red-700">
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pendingDeleteId ? (
        <ConfirmDialog
          title="Remove this template?"
          description="Events currently using it will fall back to the default reminder format."
          confirmLabel="Remove"
          danger
          onConfirm={() => handleDelete(pendingDeleteId)}
          onCancel={() => setPendingDeleteId(null)}
        />
      ) : null}
    </div>
  );
}

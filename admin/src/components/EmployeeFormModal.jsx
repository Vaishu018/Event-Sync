import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar.jsx';
import Spinner from './Spinner.jsx';
import { compressImageFile } from '../lib/imageCompression.js';

const emptyForm = { fullName: '', birthdate: '', department: '', designation: '', email: '', phone: '', posterTemplateId: '' };

export default function EmployeeFormModal({ employee, posterTemplates = [], onClose, onSubmit }) {
  const isEdit = Boolean(employee);
  const [fields, setFields] = useState(() =>
    employee
      ? {
          fullName: employee.fullName,
          birthdate: employee.birthdate,
          department: employee.department || '',
          designation: employee.designation || '',
          email: employee.email || '',
          phone: employee.phone || '',
          posterTemplateId: employee.posterTemplateId || '',
        }
      : emptyForm
  );
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(employee?.photoUrl || null);
  const [photoBlob, setPhotoBlob] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef(null);

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function setField(name, value) {
    setFields((prev) => ({ ...prev, [name]: value }));
  }

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError('');
    try {
      const blob = await compressImageFile(file);
      setPhotoBlob(blob);
      setPhotoPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setPhotoError(err.message || 'That image could not be read. Try a different file.');
    } finally {
      e.target.value = '';
    }
  }

  function validate() {
    const next = {};
    if (!fields.fullName.trim()) next.fullName = 'Name is required.';
    if (!fields.birthdate) next.birthdate = 'Date of birth is required.';
    if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) {
      next.email = 'Enter a valid email address.';
    }
    if (fields.phone && !/^[0-9+()\-.\s]{7,20}$/.test(fields.phone.trim())) {
      next.phone = 'Enter a valid phone number.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validate()) return;

    const formData = new FormData();
    formData.set('fullName', fields.fullName.trim());
    formData.set('birthdate', fields.birthdate);
    formData.set('department', fields.department.trim());
    formData.set('designation', fields.designation.trim());
    formData.set('email', fields.email.trim());
    formData.set('phone', fields.phone.trim());
    formData.set('posterTemplateId', fields.posterTemplateId);
    if (photoBlob) formData.set('photo', photoBlob, 'photo.jpg');

    setSaving(true);
    const ok = await onSubmit(formData);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="employee-form-title" className="glass-panel max-h-[90vh] w-full max-w-md overflow-y-auto p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="employee-form-title" className="text-lg font-semibold text-ink">
            {isEdit ? 'Edit employee' : 'Add employee'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={fields.fullName || '?'} photoUrl={photoPreviewUrl} size={72} />
            <div>
              <label htmlFor="photo-input" className="cursor-pointer rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.12)]">
                {photoPreviewUrl ? 'Change photo' : 'Upload photo'}
              </label>
              <input id="photo-input" type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
              {photoError ? <p className="mt-1 text-xs text-danger">{photoError}</p> : null}
            </div>
          </div>

          <Field label="Name" error={errors.fullName}>
            <input
              ref={nameInputRef}
              type="text"
              value={fields.fullName}
              onChange={(e) => setField('fullName', e.target.value)}
              placeholder="Ada Lovelace"
              className={inputClasses(errors.fullName)}
            />
          </Field>

          <Field label="Date of birth" error={errors.birthdate}>
            <input
              type="date"
              value={fields.birthdate}
              onChange={(e) => setField('birthdate', e.target.value)}
              className={inputClasses(errors.birthdate)}
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Department">
              <input
                type="text"
                value={fields.department}
                onChange={(e) => setField('department', e.target.value)}
                placeholder="Engineering"
                className={inputClasses()}
              />
            </Field>
            <Field label="Designation">
              <input
                type="text"
                value={fields.designation}
                onChange={(e) => setField('designation', e.target.value)}
                placeholder="Senior Engineer"
                className={inputClasses()}
              />
            </Field>
          </div>

          <Field label="Email" error={errors.email}>
            <input
              type="email"
              value={fields.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="ada@example.com"
              className={inputClasses(errors.email)}
            />
          </Field>

          <Field label="Phone" error={errors.phone}>
            <input
              type="tel"
              value={fields.phone}
              onChange={(e) => setField('phone', e.target.value)}
              placeholder="+1 555-123-4567"
              className={inputClasses(errors.phone)}
            />
          </Field>

          <Field label="Birthday poster">
            <select
              value={fields.posterTemplateId}
              onChange={(e) => setField('posterTemplateId', e.target.value)}
              className={inputClasses()}
            >
              <option value="">Use library default</option>
              {posterTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isDefault ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </Field>

          <div className="mt-2 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rainbow-btn flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? <Spinner size={14} /> : null}
              {saving ? 'Saving…' : 'Save employee'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function inputClasses(error) {
  return `w-full rounded-xl border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-400 ${
    error ? 'border-danger' : 'border-border'
  }`;
}

function Field({ label, error, children }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  );
}

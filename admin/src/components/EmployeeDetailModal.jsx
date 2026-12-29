import { useEffect } from 'react';
import Avatar from './Avatar.jsx';
import { daysUntilLabel, daysUntilNextBirthday, formatBirthdayDisplay } from '../lib/birthday.js';
import { GRADIENTS } from '../lib/gradients.js';

export default function EmployeeDetailModal({ employee, onClose }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const { daysUntil, isToday } = daysUntilNextBirthday(employee.birthdate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="employee-detail-title" className="glass-panel w-full max-w-sm p-6">
        <div className="mb-5 flex items-start justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={employee.fullName} photoUrl={employee.photoUrl} size={64} />
            <div>
              <h2 id="employee-detail-title" className="text-lg font-semibold text-ink">
                {employee.fullName}
              </h2>
              <p className="text-sm text-muted">{employee.employeeCode}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <dl className="flex flex-col gap-3 text-sm">
          <Row label="Birthday">
            {formatBirthdayDisplay(employee.birthdate)}
            <span
              className="icon-glow ml-2 rounded-full px-2 py-0.5 text-xs font-semibold text-white"
              style={{
                background: isToday ? GRADIENTS.today.css : GRADIENTS.upcoming.css,
                '--glow-color': isToday ? GRADIENTS.today.glow : GRADIENTS.upcoming.glow,
              }}
            >
              {isToday ? 'Today 🎂' : daysUntilLabel(daysUntil)}
            </span>
          </Row>
          <Row label="Department">{employee.department || '—'}</Row>
          <Row label="Designation">{employee.designation || '—'}</Row>
          <Row label="Email">{employee.email || '—'}</Row>
          <Row label="Phone">{employee.phone || '—'}</Row>
        </dl>
      </div>
    </div>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}

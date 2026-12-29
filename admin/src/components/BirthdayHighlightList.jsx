import Avatar from './Avatar.jsx';
import { daysUntilLabel, daysUntilNextBirthday, formatBirthdayDisplay } from '../lib/birthday.js';

export default function BirthdayHighlightList({ title, employees, emptyMessage, gradient }) {
  return (
    <div className="glass-card glass-card--interactive p-5">
      <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: gradient.css }} aria-hidden="true" />
        {title}
      </h3>
      {employees.length === 0 ? (
        <p className="text-sm text-muted">{emptyMessage}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {employees.map((employee) => {
            const { daysUntil, isToday } = daysUntilNextBirthday(employee.birthdate);
            return (
              <li key={employee.id} className="flex items-center gap-3">
                <Avatar name={employee.fullName} photoUrl={employee.photoUrl} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{employee.fullName}</p>
                  <p className="truncate text-xs text-muted">{employee.department || 'No department'}</p>
                </div>
                <span
                  className="icon-glow shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-white"
                  style={{ background: gradient.css, '--glow-color': gradient.glow }}
                >
                  {formatBirthdayDisplay(employee.birthdate)} · {isToday ? 'Today 🎂' : daysUntilLabel(daysUntil)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

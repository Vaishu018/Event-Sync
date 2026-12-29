import { useMemo, useState } from 'react';
import Avatar from './Avatar.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { daysUntilLabel, daysUntilNextBirthday, formatBirthdayDisplay } from '../lib/birthday.js';
import { GRADIENTS } from '../lib/gradients.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const COLUMNS = [
  { key: 'name', label: 'Employee' },
  { key: 'department', label: 'Department' },
  { key: 'birthday', label: 'Birthday' },
  { key: 'createdAt', label: 'Added' },
];

export default function EmployeeTable({
  employees,
  allDepartments,
  filters,
  onFiltersChange,
  onView,
  onEdit,
  onDelete,
  loading,
}) {
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  const pendingDeleteEmployee = useMemo(
    () => employees.find((e) => e.id === pendingDeleteId) || null,
    [employees, pendingDeleteId]
  );

  function toggleSort(column) {
    if (filters.sortBy === column) {
      onFiltersChange({ ...filters, sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      onFiltersChange({ ...filters, sortBy: column, sortDir: 'asc' });
    }
  }

  return (
    <div className="glass-panel overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={filters.search}
          onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
          placeholder="Search by name, code, or email…"
          className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:max-w-xs"
        />
        <div className="flex gap-3">
          <select
            value={filters.department}
            onChange={(e) => onFiltersChange({ ...filters, department: e.target.value })}
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink"
          >
            <option value="">All departments</option>
            {allDepartments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
          <select
            value={filters.birthMonth}
            onChange={(e) => onFiltersChange({ ...filters, birthMonth: e.target.value })}
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink"
          >
            <option value="">Any birth month</option>
            {MONTHS.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              {COLUMNS.map((col) => (
                <th key={col.key} className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort(col.key)} className="flex items-center gap-1 hover:text-ink">
                    {col.label}
                    {filters.sortBy === col.key ? <span aria-hidden="true">{filters.sortDir === 'asc' ? '▲' : '▼'}</span> : null}
                  </button>
                </th>
              ))}
              <th className="px-4 py-3 font-semibold">Contact</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  Loading employees&hellip;
                </td>
              </tr>
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  No employees match your filters.
                </td>
              </tr>
            ) : (
              employees.map((employee) => {
                const { daysUntil, isToday } = daysUntilNextBirthday(employee.birthdate);
                return (
                  <tr
                    key={employee.id}
                    className="border-b border-border/70 transition-colors last:border-0 hover:bg-[rgba(255,255,255,0.04)]"
                    style={isToday ? { background: 'rgba(255,140,66,0.14)' } : undefined}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={employee.fullName} photoUrl={employee.photoUrl} size={36} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{employee.fullName}</p>
                          <p className="truncate text-xs text-muted">
                            {employee.employeeCode}
                            {employee.designation ? ` · ${employee.designation}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink">{employee.department || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="text-ink">{formatBirthdayDisplay(employee.birthdate)}</span>{' '}
                      <span
                        className="icon-glow rounded-full px-2 py-0.5 text-xs font-semibold text-white"
                        style={{
                          background: isToday ? GRADIENTS.today.css : GRADIENTS.upcoming.css,
                          '--glow-color': isToday ? GRADIENTS.today.glow : GRADIENTS.upcoming.glow,
                        }}
                      >
                        {isToday ? 'Today 🎂' : daysUntilLabel(daysUntil)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">{new Date(employee.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="px-4 py-3 text-muted">
                      {employee.email || employee.phone || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <ActionButton label="View" onClick={() => onView(employee)} tone="bg-blue-500/15 text-blue-600 hover:bg-blue-500 hover:text-white">
                          👁
                        </ActionButton>
                        <ActionButton label="Edit" onClick={() => onEdit(employee)} tone="bg-violet-500/15 text-violet-600 hover:bg-violet-500 hover:text-white">
                          ✎
                        </ActionButton>
                        <ActionButton label="Delete" onClick={() => setPendingDeleteId(employee.id)} tone="bg-red-500/15 text-red-600 hover:bg-red-500 hover:text-white">
                          🗑
                        </ActionButton>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pendingDeleteEmployee ? (
        <ConfirmDialog
          title={`Remove ${pendingDeleteEmployee.fullName}?`}
          description="This permanently deletes their record, including their photo. This can't be undone."
          confirmLabel="Delete"
          danger
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={async () => {
            await onDelete(pendingDeleteEmployee.id);
            setPendingDeleteId(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ActionButton({ label, onClick, tone, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`rounded-lg p-2 text-base transition-all hover:scale-110 hover:shadow-md ${tone}`}
    >
      {children}
    </button>
  );
}

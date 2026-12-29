const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: '🏠' },
  { key: 'approvals', label: 'Approvals', icon: '✅' },
  { key: 'employees', label: 'Employees', icon: '👥' },
  { key: 'events', label: 'Add Event', icon: '⬇️' },
  { key: 'calendar', label: 'Calendar', icon: '🗓️' },
  { key: 'series', label: 'Recurring Series', icon: '🔁' },
  { key: 'notifications', label: 'Notifications', icon: '🔔' },
];

export default function Sidebar({ active, onNavigate, onOpenImport, onOpenImportEvents, onOpenLibrary, onOpenMessageTemplates, onLogout }) {
  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col gap-6 border-r border-border bg-[rgba(10,15,28,0.9)] px-5 py-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink">Event Sync</h1>
        <p className="mt-1 text-xs text-muted">Employee birthday hub</p>
      </div>

      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onNavigate(item.key)}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
              active === item.key
                ? 'rainbow-btn text-white shadow-md'
                : 'text-muted hover:bg-[rgba(255,255,255,0.06)] hover:text-ink'
            }`}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="flex flex-col gap-1 border-t border-border pt-4">
        <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Tools</p>
        <button
          type="button"
          onClick={onOpenLibrary}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted transition hover:bg-[rgba(255,255,255,0.06)] hover:text-ink"
        >
          <span aria-hidden="true">🖼️</span>
          Poster library
        </button>
        <button
          type="button"
          onClick={onOpenMessageTemplates}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted transition hover:bg-[rgba(255,255,255,0.06)] hover:text-ink"
        >
          <span aria-hidden="true">✉️</span>
          Message templates
        </button>
        <button
          type="button"
          onClick={onOpenImport}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted transition hover:bg-[rgba(255,255,255,0.06)] hover:text-ink"
        >
          <span aria-hidden="true">📥</span>
          Import employees
        </button>
        <button
          type="button"
          onClick={onOpenImportEvents}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted transition hover:bg-[rgba(255,255,255,0.06)] hover:text-ink"
        >
          <span aria-hidden="true">📥</span>
          Import events
        </button>
      </div>

      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-4">
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted transition hover:bg-[rgba(255,255,255,0.06)] hover:text-ink"
        >
          <span aria-hidden="true">🚪</span>
          Log out
        </button>
      </div>
    </aside>
  );
}

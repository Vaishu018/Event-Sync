export default function StatCard({ label, value, icon, gradient }) {
  return (
    <div className="glass-card glass-card--interactive flex items-center gap-4 p-5">
      <span
        className="icon-glow flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl"
        style={{ background: gradient.css, '--glow-color': gradient.glow }}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div>
        <p className="text-2xl font-bold tabular-nums text-ink">{value}</p>
        <p className="text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}

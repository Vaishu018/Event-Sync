import { useMemo } from 'react';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function BirthdayMonthChart({ employees }) {
  const currentMonth = new Date().getMonth();

  // Real counts only -- derived from the employee list the API returned, nothing hardcoded.
  const counts = useMemo(() => {
    const tally = new Array(12).fill(0);
    for (const e of employees) {
      const month = Number(e.birthdate.split('-')[1]) - 1;
      if (month >= 0 && month < 12) tally[month] += 1;
    }
    return tally;
  }, [employees]);

  const max = Math.max(1, ...counts);

  return (
    <div className="glass-card glass-card--interactive flex flex-col gap-2 p-5">
      <h3 className="text-base font-semibold text-ink">Birthdays by month</h3>
      <div className="flex items-end gap-1 sm:gap-2">
        {counts.map((count, i) => {
          const isCurrent = i === currentMonth;
          return (
            <div key={MONTH_LABELS[i]} className="flex flex-1 flex-col items-center gap-1">
              <span className={`text-[10px] tabular-nums ${isCurrent ? 'font-semibold text-ink' : 'text-muted'}`}>
                {count > 0 ? count : ''}
              </span>
              <div className="flex h-16 w-full items-end sm:h-20">
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{
                    height: count === 0 ? '2px' : `${Math.max(8, (count / max) * 100)}%`,
                    background: isCurrent ? 'linear-gradient(180deg, #38a8f5, #1e50dc)' : 'rgba(148, 163, 184, 0.22)',
                  }}
                  title={`${MONTH_LABELS[i]}: ${count}`}
                />
              </div>
              <span className={`text-[10px] ${isCurrent ? 'font-semibold text-ink' : 'text-muted'}`}>{MONTH_LABELS[i]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

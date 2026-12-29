import { useEffect, useRef, useState } from 'react';

/** Type-ahead employee picker: type a name, pick from the filtered dropdown. Reports the chosen employee's id via onChange. */
export default function EmployeeSearchSelect({ employees, value, onChange, placeholder = 'Search employees…', inputClassName }) {
  const selected = employees.find((e) => e.id === value) || null;
  const [query, setQuery] = useState(selected ? selected.fullName : '');
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    setQuery(selected ? selected.fullName : '');
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const matches =
    query.trim().length === 0
      ? employees.slice(0, 8)
      : employees.filter((e) => e.fullName.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (value) onChange('');
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className={inputClassName}
      />
      {open && matches.length > 0 ? (
        <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-border bg-[rgba(15,22,38,0.98)] shadow-lg">
          {matches.map((emp) => (
            <li key={emp.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(emp.id);
                  setQuery(emp.fullName);
                  setOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-sm text-ink hover:bg-[rgba(255,255,255,0.08)]"
              >
                {emp.fullName}
                {emp.department ? <span className="ml-1 text-xs text-muted">· {emp.department}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

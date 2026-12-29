import { colorForName, getInitials } from '../lib/birthday.js';

export default function Avatar({ name, photoUrl, size = 44 }) {
  const dimension = `${size}px`;
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt=""
        className="rounded-full object-cover shadow-md ring-2 ring-white/15"
        style={{ width: dimension, height: dimension }}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-md ring-2 ring-white/15"
      style={{ width: dimension, height: dimension, background: colorForName(name || '?'), fontSize: size * 0.36 }}
    >
      {getInitials(name || '?')}
    </div>
  );
}

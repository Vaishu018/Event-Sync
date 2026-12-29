import { useState } from 'react';

const MAX_TAG_LENGTH = 40;

/** Free-type tag chips, with autocomplete suggestions drawn from tags already used elsewhere. */
export default function TagInput({ tags, onChange, suggestions = [] }) {
  const [draft, setDraft] = useState('');

  function addTag(raw) {
    const text = raw.trim().slice(0, MAX_TAG_LENGTH);
    if (!text) return;
    if (tags.some((t) => t.toLowerCase() === text.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...tags, text]);
    setDraft('');
  }

  function removeTag(tag) {
    onChange(tags.filter((t) => t !== tag));
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
      removeTag(tags[tags.length - 1]);
    }
  }

  const unusedSuggestions = suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()) && s.toLowerCase().includes(draft.trim().toLowerCase()));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-1.5">
        {tags.map((tag) => (
          <span key={tag} className="flex items-center gap-1 rounded-full bg-[rgba(99,102,241,0.18)] px-2.5 py-1 text-xs font-medium text-indigo-300">
            {tag}
            <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove tag ${tag}`} className="text-indigo-300 hover:text-white">
              &times;
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => addTag(draft)}
          placeholder={tags.length === 0 ? 'Type a tag and press Enter…' : 'Add another…'}
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-sm text-ink outline-none"
        />
      </div>
      {draft.trim() && unusedSuggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {unusedSuggestions.slice(0, 6).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addTag(s)}
              className="rounded-full border border-border/60 px-2.5 py-1 text-xs text-muted transition hover:border-indigo-400 hover:text-ink"
            >
              + {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

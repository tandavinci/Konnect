'use client';
import { useState } from 'react';
import Icon from './Icon';

/** Comma/Enter-separated tag entry. Backspace on an empty field removes the last tag. */
export default function TagInput({
  id, label, tags, onChange, placeholder, max = 30,
}: {
  id: string;
  label: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  max?: number;
}) {
  const [draft, setDraft] = useState('');

  function commit() {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...tags];
    for (const p of parts) {
      if (next.length >= max) break;
      if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p.slice(0, 100));
    }
    onChange(next);
    setDraft('');
  }

  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      {tags.length > 0 && (
        <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', listStyle: 'none', marginBottom: '8px' }}>
          {tags.map((t) => (
            <li key={t} className="tag" style={{ gap: '6px' }}>
              {t}
              <button
                type="button"
                className="icon-btn"
                style={{ padding: 0 }}
                aria-label={`Remove ${t}`}
                onClick={() => onChange(tags.filter((x) => x !== t))}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          id={id}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          maxLength={100}
        />
        <button type="button" className="btn-secondary" onClick={commit} disabled={!draft.trim()}>Add</button>
      </div>
    </div>
  );
}

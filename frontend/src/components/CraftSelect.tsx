'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';

export type CraftsByDepartment = Record<string, { id: number; craft_name: string }[]>;

/** Loads the 24-craft list grouped by department. */
export function useCrafts() {
  const [departments, setDepartments] = useState<CraftsByDepartment | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getCrafts();
      setDepartments(data.departments || {});
    } catch (err) {
      setError(errorText(err, "Couldn't load the craft list. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { departments, error, loading, reload: load };
}

export function craftLabel(departments: CraftsByDepartment | null, id: number | null | undefined): string {
  if (!departments || id == null) return '';
  for (const list of Object.values(departments)) {
    const hit = list.find((c) => c.id === id);
    if (hit) return hit.craft_name;
  }
  return '';
}

export default function CraftSelect({
  id, label, departments, value, onChange, emptyLabel,
}: {
  id: string;
  label: string;
  departments: CraftsByDepartment;
  value: number | null;
  onChange: (v: number | null) => void;
  emptyLabel?: string; // when set, shows a leading "none" option
}) {
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">{emptyLabel || 'Choose a craft'}</option>
        {Object.entries(departments).map(([dept, crafts]) => (
          <optgroup key={dept} label={dept}>
            {crafts.map((c) => <option key={c.id} value={c.id}>{c.craft_name}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

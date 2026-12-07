import { useId } from 'react';
import { FACULTIES, normalizeDepartment } from '../utils/departments';

/**
 * The "Department" dropdown: every department of Daffodil International University, grouped by faculty.
 * value / onChange work like a text input (onChange gets an event). An older free-text value that is not in
 * the list is still shown (as "current") so saving a profile never loses it.
 */
export default function DepartmentSelect({ id, label = 'Department', value, onChange, error, required = false, hint, name = 'department' }) {
  const autoId = useId();
  const selectId = id || autoId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;
  const known = normalizeDepartment(value);
  const shown = known || value || '';
  const legacy = value && !known;

  return (
    <div>
      <label htmlFor={selectId} className="label">
        {label}
        {!required && <span className="ml-1.5 font-normal text-ink-faint">(optional)</span>}
      </label>
      <select
        id={selectId}
        name={name}
        className="input"
        value={shown}
        onChange={onChange}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={[error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(' ') || undefined}
        required={required}
      >
        <option value="">{required ? 'Choose your department' : 'Not selected'}</option>
        {legacy && <option value={value}>{value} (current)</option>}
        {FACULTIES.map((f) => (
          <optgroup key={f.faculty} label={f.faculty}>
            {f.departments.map(([deptName, code]) => (
              <option key={deptName} value={deptName}>
                {deptName} ({code})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-[13px] text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-[13px] font-medium text-coral-600">
          {error}
        </p>
      )}
    </div>
  );
}

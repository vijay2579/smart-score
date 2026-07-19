import { FORM_INPUT } from "../../styles/ui";

export default function AdminNumberField({
  id,
  label,
  hint,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  disabled = false,
  compact = false,
  className = "",
}) {
  if (compact) {
    return (
      <label
        htmlFor={id}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-slate-600 ${className}`.trim()}
      >
        {label}
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={onChange}
          className="w-14 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-center text-xs font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        />
      </label>
    );
  }

  return (
    <div className={`min-w-0 ${className}`.trim()}>
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold text-slate-500">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={onChange}
        className={`${FORM_INPUT} bg-white py-1.5 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-60`}
      />
      {hint ? <p className="mt-1 text-[11px] text-slate-400">{hint}</p> : null}
    </div>
  );
}

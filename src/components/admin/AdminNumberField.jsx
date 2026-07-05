import { FORM_INPUT } from "../../styles/ui";

export default function AdminNumberField({
  id,
  label,
  hint,
  value,
  onChange,
  min = 0,
  step = 1,
  className = "",
}) {
  return (
    <div className={`min-w-0 ${className}`.trim()}>
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold text-slate-500">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        step={step}
        value={value}
        onChange={onChange}
        className={`${FORM_INPUT} bg-white py-1.5 text-sm font-semibold text-slate-800`}
      />
      {hint ? <p className="mt-1 text-[11px] text-slate-400">{hint}</p> : null}
    </div>
  );
}

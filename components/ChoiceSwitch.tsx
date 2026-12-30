import { useId, type ReactNode } from "react";

/** A few choices side by side as signs, each with its name for screen readers. */
export function ChoiceSwitch<Value extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: Value; label: string; sign: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <div className="scheme-switch" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} title={option.label}>
          <input className="sr-only" type="radio" name={name} value={option.value} checked={value === option.value}
            onChange={() => onChange(option.value)} />
          <span className="sr-only">{option.label}</span>
          {option.sign}
        </label>
      ))}
    </div>
  );
}

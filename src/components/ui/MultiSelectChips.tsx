"use client";

interface Option {
  value: string;
  label: string;
}

interface MultiSelectChipsProps {
  options: Option[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}

export default function MultiSelectChips({
  options,
  value,
  onChange,
  disabled = false,
}: MultiSelectChipsProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const selected = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            onClick={() =>
              onChange(
                selected
                  ? value.filter((item) => item !== option.value)
                  : [...value, option.value]
              )
            }
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              selected
                ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

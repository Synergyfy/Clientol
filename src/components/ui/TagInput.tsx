"use client";

import { useId, useState } from "react";

interface TagInputProps {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  maxItems?: number;
  uppercase?: boolean;
  disabled?: boolean;
}

export default function TagInput({
  id,
  value,
  onChange,
  placeholder = "Type and press Enter",
  suggestions,
  maxItems = 30,
  uppercase = false,
  disabled = false,
}: TagInputProps) {
  const [draft, setDraft] = useState("");
  const listId = useId();

  const addTag = () => {
    const normalized = uppercase ? draft.trim().toUpperCase() : draft.trim();
    if (!normalized) return;
    if (value.includes(normalized)) {
      setDraft("");
      return;
    }
    if (value.length >= maxItems) return;
    onChange([...value, normalized]);
    setDraft("");
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-2 py-1.5 focus-within:border-primary">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-md bg-primary-fixed px-2 py-0.5 text-[11px] font-semibold text-on-primary-fixed-variant"
          >
            {tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((item) => item !== tag))}
              className="text-on-primary-fixed-variant/70 hover:text-on-primary-fixed-variant"
              aria-label={`Remove ${tag}`}
              disabled={disabled}
            >
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          list={suggestions ? listId : undefined}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              addTag();
            }
            if (event.key === "Backspace" && !draft && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={addTag}
          placeholder={value.length === 0 ? placeholder : undefined}
          className="min-w-[120px] flex-1 bg-transparent text-xs text-on-surface outline-hidden placeholder:text-outline"
        />
      </div>
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      )}
      <p className="text-[10px] text-outline mt-1">
        Press Enter or comma to add. {value.length}/{maxItems}
      </p>
    </div>
  );
}

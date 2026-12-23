"use client";

import { useId, useMemo, useState } from "react";

import { COUNTRY_CODES, countryLabel } from "@/lib/countries";

interface CountryMultiSelectProps {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  maxItems?: number;
  disabled?: boolean;
}

export default function CountryMultiSelect({
  id,
  value,
  onChange,
  placeholder = "Search countries…",
  maxItems = 20,
  disabled = false,
}: CountryMultiSelectProps) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const normalizedValue = useMemo(
    () => value.map((code) => code.toUpperCase()),
    [value]
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const available = COUNTRY_CODES.filter(
      (code) => !normalizedValue.includes(code)
    );
    if (!q) return available.slice(0, 8);
    return available
      .filter((code) => {
        const label = countryLabel(code).toLowerCase();
        return code.toLowerCase().includes(q) || label.includes(q);
      })
      .slice(0, 8);
  }, [normalizedValue, query]);

  const addCountry = (code: string) => {
    if (normalizedValue.includes(code) || normalizedValue.length >= maxItems) {
      return;
    }
    onChange([...normalizedValue, code]);
    setQuery("");
    setOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const exactCode = query.trim().toUpperCase();
      const first = matches[0];
      if (COUNTRY_CODES.includes(exactCode as (typeof COUNTRY_CODES)[number])) {
        addCountry(exactCode);
      } else if (first) {
        addCountry(first);
      }
    }
    if (event.key === "Backspace" && !query && normalizedValue.length > 0) {
      onChange(normalizedValue.slice(0, -1));
    }
  };

  return (
    <div>
      <div className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-2.5 py-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10">
        {normalizedValue.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {normalizedValue.map((code) => (
              <span
                key={code}
                className="inline-flex items-center gap-1 rounded-full bg-primary-fixed px-2.5 py-1 text-[11px] font-semibold text-on-primary-fixed-variant"
              >
                {countryLabel(code)}
                <button
                  type="button"
                  onClick={() =>
                    onChange(normalizedValue.filter((item) => item !== code))
                  }
                  aria-label={`Remove ${countryLabel(code)}`}
                  disabled={disabled}
                  className="text-on-primary-fixed-variant/70 hover:text-on-primary-fixed-variant"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    close
                  </span>
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <input
          id={id}
          type="text"
          value={query}
          disabled={disabled}
          list={listId}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="min-h-9 w-full bg-transparent text-sm text-on-surface outline-hidden placeholder:text-outline"
        />
      </div>
      <datalist id={listId}>
        {COUNTRY_CODES.map((code) => (
          <option key={code} value={countryLabel(code)} />
        ))}
      </datalist>
      {open && matches.length > 0 ? (
        <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-1.5 shadow-lg">
          {matches.map((code) => (
            <button
              key={code}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addCountry(code)}
              className="flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-on-surface hover:bg-surface-container-low"
            >
              <span>{countryLabel(code)}</span>
              <span className="font-mono text-[10px] text-outline">{code}</span>
            </button>
          ))}
        </div>
      ) : null}
      <p className="mt-1 text-[10px] text-outline">
        {normalizedValue.length}/{maxItems} selected. Search by country name or
        code and tap to add.
      </p>
    </div>
  );
}

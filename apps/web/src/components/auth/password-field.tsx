'use client';

import { useState, type InputHTMLAttributes } from 'react';

type PasswordFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> & {
  readonly label: string;
};

export function PasswordField({
  label,
  className,
  id,
  name,
  ...inputProps
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const inputId = id ?? name ?? label.toLowerCase().replace(/\s+/g, '-');

  return (
    <label className="block space-y-2 text-base" htmlFor={inputId}>
      <span className="font-medium text-ink">{label}</span>
      <div className="relative">
        <input
          {...inputProps}
          id={inputId}
          name={name}
          type={visible ? 'text' : 'password'}
          className={`input-field pr-24 ${className ?? ''}`}
        />
        <button
          type="button"
          className="absolute inset-y-0 right-2 my-auto h-9 rounded-md px-3 text-sm font-medium text-secondary transition hover:text-accent"
          onClick={() => setVisible((value) => !value)}
          aria-pressed={visible}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </label>
  );
}

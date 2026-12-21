'use client';

import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger';

const variantClasses: Record<Variant, string> = {
  primary: 'bg-accent text-canvas hover:bg-accent-hover',
  secondary: 'border border-border text-secondary hover:border-accent/50 hover:text-ink',
  danger: 'border border-border text-secondary hover:border-red-500/60 hover:text-red-300',
};

/** Small action button used in reader rows; keeps rows to a single line. */
export function CompactButton({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 ${variantClasses[variant]} ${className}`}
      {...props}
    />
  );
}

export function StatusPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
      {children}
    </span>
  );
}

export function InlineMessage({
  tone,
  children,
}: {
  tone: 'success' | 'error';
  children: React.ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`text-xs ${tone === 'error' ? 'text-red-300' : 'text-secondary'}`}
    >
      {children}
    </p>
  );
}

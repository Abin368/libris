'use client';

type StarRatingProps = {
  value: number;
  onChange?: (value: number) => void;
  max?: number;
  readOnly?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  id?: string;
};

export function StarRating({
  value,
  onChange,
  max = 5,
  readOnly = false,
  size = 'md',
  label = 'Rating',
  id = 'star-rating',
}: StarRatingProps) {
  const starClass = size === 'sm' ? 'text-base' : 'text-2xl';
  const interactive = !readOnly && typeof onChange === 'function';

  return (
    <div
      role={interactive ? 'radiogroup' : 'img'}
      aria-label={
        interactive
          ? label
          : `${value} out of ${max} stars`
      }
      className="inline-flex items-center gap-1"
    >
      {Array.from({ length: max }, (_, index) => {
        const starValue = index + 1;
        const filled = starValue <= value;
        if (!interactive) {
          return (
            <span
              key={starValue}
              aria-hidden="true"
              className={`${starClass} ${filled ? 'text-teal' : 'text-ink/20'}`}
            >
              ★
            </span>
          );
        }

        return (
          <button
            key={starValue}
            type="button"
            role="radio"
            aria-checked={value === starValue}
            aria-label={`${starValue} star${starValue === 1 ? '' : 's'}`}
            id={starValue === 1 ? id : undefined}
            disabled={readOnly}
            onClick={() => onChange?.(starValue)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                event.preventDefault();
                onChange?.(Math.min(max, value + 1 || 1));
              }
              if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                event.preventDefault();
                onChange?.(Math.max(1, (value || 1) - 1));
              }
            }}
            className={`${starClass} leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
              filled ? 'text-teal' : 'text-ink/25 hover:text-teal/70'
            }`}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

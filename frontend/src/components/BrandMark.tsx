import { cn } from '@/lib/utils';

/**
 * Approved Concept 2 Hexagon Atelier Crest for SPC Hardware Studio (spc-logo.svg).
 * Adapts automatically to Espresso Dark (#E6AA3C / #F7F3EC) and Kem Cacao Light (#6F4E37 / #141210).
 */
export function BrandMark({
  className,
  showWordmark = true,
}: {
  className?: string;
  showWordmark?: boolean;
}) {
  if (!showWordmark) {
    return (
      <svg
        viewBox="0 0 48 52"
        fill="none"
        aria-hidden="true"
        className={cn('h-9 w-9 shrink-0', className)}
      >
        <g stroke="var(--primary)" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="24,4 43,15 43,37 24,48 5,37 5,15" strokeWidth="2.2" />
          <polygon points="24,14.5 32.8,19.6 32.8,32.4 24,37.5 15.2,32.4 15.2,19.6" strokeWidth="1.7" />
          <polygon points="17.8,21 24,31.2 30.2,21 24,17.2" strokeWidth="1.7" />
          <path
            d="M24 4v10.5M24 37.5V48M5 15l10.2 4.6M43 15l-10.2 4.6M5 26h5.5l4.7-6.4M43 26h-5.5l-4.7-6.4M10.5 18.2v15.6l7.5 4.6M37.5 18.2v15.6l-7.5 4.6"
            strokeWidth="1.5"
          />
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 210 52"
      fill="none"
      role="img"
      aria-label="SPC Hardware Studio"
      className={cn('h-9 w-auto shrink-0', className)}
    >
      <g stroke="var(--primary)" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="24,4 43,15 43,37 24,48 5,37 5,15" strokeWidth="2.2" />
        <polygon points="24,14.5 32.8,19.6 32.8,32.4 24,37.5 15.2,32.4 15.2,19.6" strokeWidth="1.7" />
        <polygon points="17.8,21 24,31.2 30.2,21 24,17.2" strokeWidth="1.7" />
        <path
          d="M24 4v10.5M24 37.5V48M5 15l10.2 4.6M43 15l-10.2 4.6M5 26h5.5l4.7-6.4M43 26h-5.5l-4.7-6.4M10.5 18.2v15.6l7.5 4.6M37.5 18.2v15.6l-7.5 4.6"
          strokeWidth="1.5"
        />
      </g>
      <text
        x="58"
        y="30"
        fill="var(--foreground)"
        fontFamily="Inter, system-ui, -apple-system, sans-serif"
        fontSize="26"
        fontWeight="700"
        letterSpacing="0.5"
      >
        SPC
      </text>
      <text
        x="59"
        y="42"
        fill="var(--primary)"
        fontFamily="Inter, system-ui, -apple-system, sans-serif"
        fontSize="8.5"
        fontWeight="600"
        letterSpacing="2.2"
      >
        HARDWARE STUDIO
      </text>
    </svg>
  );
}

/**
 * User avatar badge derived from fullName initials and role.
 */
export function UserAvatar({
  fullName,
  role = 'USER',
  size = 'md',
}: {
  fullName: string;
  role?: 'USER' | 'ADMIN';
  size?: 'sm' | 'md';
}) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
      : fullName.slice(0, 2).toUpperCase() || 'PC';

  const dims = size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs';
  const tone =
    role === 'ADMIN'
      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-primary/45'
      : 'bg-secondary text-foreground ring-1 ring-border';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight',
        dims,
        tone,
      )}
    >
      {initials}
    </span>
  );
}

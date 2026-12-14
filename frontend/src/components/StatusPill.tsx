import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface StatusPillProps {
  tone: 'ok' | 'warn' | 'err' | 'info';
  label: string;
}

const TONE_STYLES: Record<StatusPillProps['tone'], { pill: string; dot: string }> = {
  ok: {
    pill: 'border-transparent bg-[var(--ok-soft)] text-[var(--ok)]',
    dot: 'bg-[var(--ok)]',
  },
  warn: {
    pill: 'border-transparent bg-[var(--warn-soft)] text-[var(--warn)]',
    dot: 'bg-[var(--warn)]',
  },
  err: {
    pill: 'border-transparent bg-[var(--err-soft)] text-[var(--err)]',
    dot: 'bg-[var(--err)]',
  },
  info: {
    pill: 'border-transparent bg-[var(--accent-soft)] text-[var(--accent-text)]',
    dot: 'bg-[var(--accent-text)]',
  },
};

export function StatusPill({ tone, label }: StatusPillProps) {
  const styles = TONE_STYLES[tone];
  return (
    <Badge
      variant="outline"
      className={cn('gap-1.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium', styles.pill)}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', styles.dot)} aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
}

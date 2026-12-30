import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AiNoticeBanner({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-2xl border border-status-info-border bg-status-info-bg/70 px-3.5 py-2.5 text-xs leading-5 text-status-info-fg',
        compact && 'rounded-xl px-3 py-2 text-[11.5px] leading-4',
        className,
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      <p>
        <span className="font-semibold">Decision support only.</span> AI extracts details and
        highlights resume evidence—it never automatically rejects or ranks candidates. HR makes
        every hiring decision.
      </p>
    </div>
  );
}

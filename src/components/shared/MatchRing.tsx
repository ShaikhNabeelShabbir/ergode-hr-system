import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface MatchRingProps {
  percentage: number | null;
  breakdown?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function MatchRing({ percentage, breakdown, size = 'md', className }: MatchRingProps) {
  if (percentage === null || Number.isNaN(percentage)) {
    return (
      <span className={cn('text-xs font-medium text-foreground-tertiary tabular-nums', className)}>
        —
      </span>
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = size === 'sm' ? 12 : size === 'lg' ? 20 : 15;
  const stroke = size === 'sm' ? 2.5 : size === 'lg' ? 3.5 : 3;
  const dim = (radius + stroke) * 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 70
      ? 'stroke-status-matched-fg'
      : clamped >= 40
        ? 'stroke-status-partial-fg'
        : 'stroke-status-missing-fg';

  const content = (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} className="-rotate-90 shrink-0">
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          className="stroke-border"
          strokeWidth={stroke}
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          className={cn(strokeColor, 'transition-all duration-300 ease-out')}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span
        className={cn(
          'font-semibold tabular-nums text-foreground',
          size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-lg' : 'text-[13px]',
        )}
      >
        {clamped}%
      </span>
    </div>
  );

  if (!breakdown) return content;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="cursor-help">{content}</div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-medium">Deterministic Skill Alignment</p>
        <p className="mt-0.5 text-foreground-secondary">{breakdown}</p>
        <p className="mt-1 text-[11px] text-foreground-tertiary">
          For review guidance only — not a hiring decision.
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

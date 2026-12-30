import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';
import { cn, formatDate, getInitials } from '@/lib/utils';
import type { CreatorProfile } from '@/types/domain';

interface AttributionBadgeProps {
  label: 'Created by' | 'Uploaded by';
  person: CreatorProfile | null | undefined;
  timestamp?: string | null;
  className?: string;
  compact?: boolean;
}

/**
 * Shared-workspace ownership marker explaining which HR team member created a
 * job opening or uploaded a candidate resume (shows "You" for current user).
 */
export function AttributionBadge({
  label,
  person,
  timestamp,
  className,
  compact = false,
}: AttributionBadgeProps) {
  const { user } = useAuth();
  const isSelf = Boolean(person?.id && user?.id && person.id === user.id);
  const resolvedName =
    person?.full_name?.trim() ||
    person?.email?.split('@')[0] ||
    'HR team';
  const displayName = isSelf ? 'You' : resolvedName;

  const content = (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs text-foreground-tertiary min-w-0',
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold leading-none',
          isSelf
            ? 'bg-primary-soft text-primary'
            : 'bg-secondary text-foreground-secondary',
        )}
        aria-hidden="true"
      >
        {getInitials(resolvedName)}
      </span>
      <span className="truncate">
        {compact ? '' : `${label} `}
        <span className={cn('font-medium', isSelf ? 'text-primary' : 'text-foreground-secondary')}>
          {displayName}
        </span>
      </span>
    </span>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>{content}</TooltipTrigger>
      <TooltipContent>
        <p className="font-medium">
          {label} {resolvedName}
          {isSelf ? ' (You)' : ''}
        </p>
        {person?.email && <p className="text-foreground-secondary">{person.email}</p>}
        {timestamp && (
          <p className="mt-0.5 text-[11px] text-foreground-tertiary">
            {formatDate(timestamp)}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

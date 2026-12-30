import { Link } from 'react-router-dom';
import { Copy, ArrowRight } from 'lucide-react';

interface DuplicateAlertProps {
  duplicateOfApplicationId: string | null;
  reason: string | null;
}

/**
 * Non-blocking duplicate resume warning (Bonus Feature #2).
 * Links HR directly to the matching application — never auto-rejects or deletes.
 */
export function DuplicateAlert({ duplicateOfApplicationId, reason }: DuplicateAlertProps) {
  if (!duplicateOfApplicationId) return null;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-status-partial-border bg-status-partial-bg px-3.5 py-2.5 text-xs leading-5 text-status-partial-fg sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5 min-w-0">
        <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <div className="min-w-0">
          <p className="font-semibold">Possible duplicate resume detected</p>
          <p className="opacity-90">
            {reason || 'This submission appears similar to an existing application.'} HR decides
            whether to keep or merge.
          </p>
        </div>
      </div>
      <Link
        to={`/candidates/${duplicateOfApplicationId}`}
        className="inline-flex shrink-0 items-center gap-1 self-start rounded-[8px] border border-status-partial-border bg-card/60 px-2.5 py-1 text-xs font-medium text-status-partial-fg transition-colors hover:bg-card sm:self-center"
      >
        View existing
        <ArrowRight className="h-3 w-3" />
      </Link>
    </div>
  );
}

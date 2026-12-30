import * as React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useUpdateJobWeights } from '@/hooks/useJobs';

interface SkillWeightEditorProps {
  jobId: string;
  requiredWeight: number;
  preferredWeight: number;
  hasPreferredSkills: boolean;
}

/**
 * Transparent configurable skills-match weighting control (Bonus Feature #4).
 * Adjusts Required vs. Preferred weight split and recalculates deterministic
 * alignment percentages across all applicants of the job.
 */
export function SkillWeightEditor({
  jobId,
  requiredWeight,
  preferredWeight,
  hasPreferredSkills,
}: SkillWeightEditorProps) {
  const mutation = useUpdateJobWeights();
  const [reqPct, setReqPct] = React.useState(requiredWeight);
  const prefPct = 100 - reqPct;

  React.useEffect(() => {
    setReqPct(requiredWeight);
  }, [requiredWeight, preferredWeight]);

  const dirty = reqPct !== requiredWeight || prefPct !== preferredWeight;

  const handleSave = async () => {
    try {
      const updated = await mutation.mutateAsync({
        jobId,
        requiredWeight: reqPct,
        preferredWeight: prefPct,
      });
      toast.success(
        updated > 0
          ? `Weights saved (${reqPct}% / ${prefPct}%) · recalculated ${updated} applicant${updated === 1 ? '' : 's'}`
          : `Weights saved (${reqPct}% required / ${prefPct}% preferred)`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save skill weights');
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-foreground-secondary" strokeWidth={1.75} />
          <p className="text-[13px] font-semibold text-foreground">
            Skills-Match Weighting
          </p>
        </div>
        <p className="text-xs font-medium text-foreground-secondary tabular-nums">
          {hasPreferredSkills
            ? `Required ${reqPct}% · Preferred ${prefPct}%`
            : 'Required 100% (no preferred skills listed)'}
        </p>
      </div>

      {hasPreferredSkills ? (
        <>
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={reqPct}
              onChange={(e) => setReqPct(Number(e.target.value))}
              aria-label="Required skills weight percentage"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-primary"
            />
            <div className="flex justify-between text-[11px] text-foreground-tertiary tabular-nums">
              <span>0% Required</span>
              <span>50 / 50</span>
              <span>100% Required</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11.5px] text-foreground-tertiary">
              Formula: Matched = 1.0 · Partial = 0.5 · Missing = 0.0 (deterministic — never AI-invented).
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleSave()}
              disabled={!dirty || mutation.isPending}
            >
              {mutation.isPending ? 'Recalculating…' : 'Save & Recalculate'}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-xs text-foreground-tertiary">
          Add at least one preferred skill to customize the required vs. preferred weight ratio.
        </p>
      )}
    </div>
  );
}

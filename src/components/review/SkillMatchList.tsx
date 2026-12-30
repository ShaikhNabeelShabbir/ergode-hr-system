import * as React from 'react';
import { CheckCircle2, AlertCircle, MinusCircle, Quote, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useOverrideSkillMatch } from '@/hooks/useCandidateDetail';
import { formatScoreBreakdown } from '@/lib/scoring';
import { cn } from '@/lib/utils';
import type { SkillMatchStatus } from '@/types/database';
import type { SkillMatchWithSkill } from '@/types/domain';

interface SkillMatchListProps {
  applicationId: string;
  matches: SkillMatchWithSkill[];
  requiredWeightPct: number;
  preferredWeightPct: number;
}

const STATUS_META: Record<
  SkillMatchStatus,
  { label: string; icon: typeof CheckCircle2; badgeVariant: 'matched' | 'partial' | 'missing' }
> = {
  matched: { label: 'Matched', icon: CheckCircle2, badgeVariant: 'matched' },
  partial: { label: 'Partial', icon: AlertCircle, badgeVariant: 'partial' },
  missing: { label: 'Missing', icon: MinusCircle, badgeVariant: 'missing' },
};

export function SkillMatchList({
  applicationId,
  matches,
  requiredWeightPct,
  preferredWeightPct,
}: SkillMatchListProps) {
  const overrideMutation = useOverrideSkillMatch(applicationId);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draftStatus, setDraftStatus] = React.useState<SkillMatchStatus>('matched');
  const [draftNote, setDraftNote] = React.useState('');

  const scoreRows = matches.map((m) => ({
    id: m.id,
    priority: m.job_skills.priority,
    weight: Number(m.job_skills.weight ?? 1),
    status: m.status,
  }));

  const breakdown = formatScoreBreakdown(scoreRows, requiredWeightPct, preferredWeightPct);

  const openEditor = (m: SkillMatchWithSkill) => {
    setEditingId(m.id);
    setDraftStatus(m.status);
    setDraftNote(m.hr_note ?? '');
  };

  // Region: Persist manual HR override, mark source='human', and recalculate match %
  const handleSave = async (m: SkillMatchWithSkill) => {
    try {
      await overrideMutation.mutateAsync({
        skillMatchId: m.id,
        skillName: m.job_skills.skill_name,
        previousStatus: m.status,
        newStatus: draftStatus,
        hrNote: draftNote,
        allMatchesForScore: scoreRows,
        requiredWeightPct,
        preferredWeightPct,
      });
      setEditingId(null);
      toast.success(`Updated "${m.job_skills.skill_name}" and recalculated alignment`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save override');
    }
  };

  if (matches.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Skill Requirements Comparison</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-[13px] text-foreground-secondary">
            No skill comparison records exist yet. Run resume analysis to compare against the job's required and preferred skills.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-foreground-secondary">
        <p className="font-medium text-foreground">Transparent Alignment Formula</p>
        <p className="mt-0.5 tabular-nums">{breakdown}</p>
        <p className="mt-1 text-[11px] text-foreground-tertiary">
          Matched = 1.0 · Partial = 0.5 · Missing = 0.0. Overrides immediately recalculate this percentage.
        </p>
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {matches.map((m) => {
          const meta = STATUS_META[m.status];
          const Icon = meta.icon;
          const isEditing = editingId === m.id;

          return (
            <div key={m.id} className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h4 className="text-sm font-semibold text-foreground">
                    {m.job_skills.skill_name}
                  </h4>
                  <Badge variant="outline" className="text-[10.5px] uppercase tracking-wide">
                    {m.job_skills.priority}
                  </Badge>
                  <Badge variant={meta.badgeVariant}>
                    <Icon className="h-3 w-3" strokeWidth={2} />
                    {meta.label}
                  </Badge>
                  <Badge variant={m.source === 'human' ? 'matched' : 'info'} className="text-[10.5px]">
                    {m.source === 'human' ? 'Human Override' : 'AI'}
                  </Badge>
                </div>

                {!isEditing && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => openEditor(m)}>
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Override
                  </Button>
                )}
              </div>

              {m.reasoning && (
                <p className="text-[13px] leading-5 text-foreground-secondary">{m.reasoning}</p>
              )}

              {m.evidence_quote && (
                <blockquote className="flex items-start gap-2 rounded-r-xl border-l-2 border-primary/45 bg-surface-subtle px-3 py-2 text-xs italic leading-5 text-foreground-secondary">
                  <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span>“{m.evidence_quote}”</span>
                </blockquote>
              )}

              {m.hr_note && !isEditing && (
                <div className="rounded-xl border border-status-matched-border/70 bg-status-matched-bg/50 px-3 py-2 text-xs text-status-matched-fg">
                  <span className="font-semibold">HR note:</span> {m.hr_note}
                </div>
              )}

              {isEditing && (
                <div className="space-y-3 rounded-xl border border-border bg-surface-subtle p-3.5">
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Override status">
                    {(['matched', 'partial', 'missing'] as SkillMatchStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setDraftStatus(st)}
                        className={cn(
                          'rounded-[9px] border px-3 py-1.5 text-xs font-medium capitalize transition-colors',
                          draftStatus === st
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-border bg-card text-foreground-secondary hover:text-foreground',
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <Textarea
                    rows={2}
                    placeholder="Optional note explaining why you adjusted this match…"
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingId(null)}
                      disabled={overrideMutation.isPending}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleSave(m)}
                      disabled={overrideMutation.isPending}
                    >
                      {overrideMutation.isPending ? 'Saving…' : 'Save Override'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </Card>
    </div>
  );
}

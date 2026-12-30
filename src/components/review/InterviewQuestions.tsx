import { Sparkles, MessageSquareText, Trash2, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import {
  useDeleteInterviewQuestion,
  useGenerateInterviewQuestions,
  useInterviewQuestions,
} from '@/hooks/useInterviewQuestions';
import type { InterviewQuestionCategory } from '@/types/database';

const CATEGORY_META: Record<
  InterviewQuestionCategory,
  { label: string; variant: BadgeProps['variant'] }
> = {
  technical: { label: 'Technical', variant: 'default' },
  experience: { label: 'Experience', variant: 'interview' },
  gap_probe: { label: 'Gap Probe', variant: 'partial' },
  behavioral: { label: 'Behavioral', variant: 'info' },
};

/**
 * Role-specific interview questions panel (Bonus Feature #1).
 * Calls `POST /api/v1/applications/:id/interview-questions` grounded in the
 * job requirements, matched skills, and identified gaps.
 */
export function InterviewQuestions({ applicationId }: { applicationId: string }) {
  const query = useInterviewQuestions(applicationId);
  const genMutation = useGenerateInterviewQuestions(applicationId);
  const delMutation = useDeleteInterviewQuestion(applicationId);

  const questions = query.data ?? [];

  const handleGenerate = async () => {
    try {
      await genMutation.mutateAsync();
      toast.success('Role-specific interview questions generated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to generate questions');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await delMutation.mutateAsync(id);
      toast.success('Question removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove question');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-foreground-secondary">
          AI-drafted interview prompts grounded in this candidate's matched skills and gaps.
        </p>
        <Button
          type="button"
          size="sm"
          variant={questions.length > 0 ? 'outline' : 'default'}
          onClick={() => void handleGenerate()}
          disabled={genMutation.isPending}
        >
          {genMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : questions.length > 0 ? (
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {genMutation.isPending
            ? 'Generating…'
            : questions.length > 0
              ? 'Regenerate'
              : 'Generate Questions'}
        </Button>
      </div>

      {query.error && (
        <ErrorBanner
          message={query.error instanceof Error ? query.error.message : 'Unable to load interview questions.'}
          onRetry={() => void query.refetch()}
        />
      )}

      {query.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-4 space-y-2.5">
              <div className="flex gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </Card>
          ))}
        </div>
      ) : questions.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          title="No interview questions yet"
          description="Generate 6–8 fair, role-specific questions tailored to this candidate's strengths and skill gaps."
          action={
            <Button onClick={() => void handleGenerate()} disabled={genMutation.isPending}>
              <Sparkles className="h-4 w-4" strokeWidth={1.75} />
              Generate Questions
            </Button>
          }
          className="py-10"
        />
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const meta = CATEGORY_META[q.category] ?? CATEGORY_META.technical;
            return (
              <Card key={q.id} className="overflow-hidden">
                <CardHeader className="pb-2 pt-4 px-4 sm:px-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      {q.target_skill && <Badge variant="outline">{q.target_skill}</Badge>}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void handleDelete(q.id)}
                      disabled={delMutation.isPending}
                      aria-label="Remove question"
                      className="text-foreground-tertiary hover:text-destructive shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Button>
                  </div>
                  <CardTitle className="pt-1.5 text-[14px] font-medium leading-5 text-foreground">
                    {q.question}
                  </CardTitle>
                </CardHeader>
                {(q.what_to_listen_for || q.evidence_context) && (
                  <CardContent className="space-y-1.5 px-4 pb-4 pt-0 sm:px-5 text-xs text-foreground-secondary">
                    {q.what_to_listen_for && (
                      <p>
                        <span className="font-semibold text-foreground">What to listen for:</span>{' '}
                        {q.what_to_listen_for}
                      </p>
                    )}
                    {q.evidence_context && (
                      <p className="italic text-foreground-tertiary">
                        Context: {q.evidence_context}
                      </p>
                    )}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

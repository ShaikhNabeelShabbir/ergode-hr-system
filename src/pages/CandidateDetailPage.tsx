import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Trash2, FileText, PanelRightClose, PanelRightOpen, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useCandidateDetail } from '@/hooks/useCandidateDetail';
import { useDeleteApplication, useRunScreening } from '@/hooks/useApplications';
import { formatScoreBreakdown } from '@/lib/scoring';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CandidateDetailSkeleton } from '@/components/shared/PageSkeletons';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AiNoticeBanner } from '@/components/shared/AiNoticeBanner';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { MatchRing } from '@/components/shared/MatchRing';
import { AttributionBadge } from '@/components/shared/AttributionBadge';
import { ProcessingStatusBadge } from '@/components/shared/StatusBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { ProfileSummaryCard } from '@/components/review/ProfileSummaryCard';
import { SkillMatchList } from '@/components/review/SkillMatchList';
import { EvaluationSummary } from '@/components/review/EvaluationSummary';
import { DuplicateAlert } from '@/components/review/DuplicateAlert';
import { InterviewQuestions } from '@/components/review/InterviewQuestions';
import { PdfPreviewPane } from '@/components/review/PdfPreviewPane';
import { HrNotesCard, StatusControl } from '@/components/review/StatusControl';
import { AuditHistory } from '@/components/review/AuditHistory';

export function CandidateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const detailQuery = useCandidateDetail(id);
  const rerunMutation = useRunScreening();
  const deleteMutation = useDeleteApplication();

  const [showPdfDesktop, setShowPdfDesktop] = React.useState(true);
  const [mobilePane, setMobilePane] = React.useState<'review' | 'pdf'>('review');
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const app = detailQuery.data;

  if (detailQuery.isLoading) {
    return <CandidateDetailSkeleton />;
  }

  if (detailQuery.error || !app) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <ErrorBanner
          title="Candidate application not found"
          message={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : 'Unable to load candidate details.'
          }
        />
        <Button asChild variant="outline">
          <Link to="/candidates">Back to Candidates</Link>
        </Button>
      </div>
    );
  }

  const candidateName = app.candidates?.full_name || app.resume_filename;
  const breakdown = formatScoreBreakdown(
    app.skill_matches.map((m) => ({
      priority: m.job_skills.priority,
      weight: Number(m.job_skills.weight ?? 1),
      status: m.status,
    })),
    app.jobs.required_weight,
    app.jobs.preferred_weight,
  );

  const handleRerun = async () => {
    try {
      await rerunMutation.mutateAsync(app.id);
      toast.success('Resume re-analyzed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to re-analyze resume.');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync({
        applicationId: app.id,
        storagePath: app.resume_storage_path,
      });
      toast.success('Application removed');
      navigate('/candidates', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete application');
    }
  };

  const isProcessing = app.processing_status === 'processing' || rerunMutation.isPending;

  return (
    <div className="space-y-5">
      {/* Region: Top Header — back nav, analysis trigger, PDF toggle, match ring & manual status */}
      <div className="flex flex-col gap-4 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/candidates"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Candidates
          </Link>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRerun()}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span className="hidden sm:inline">
                {app.processing_status === 'completed' ? 'Re-analyze' : 'Run Analysis'}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setShowPdfDesktop((p) => !p)}
              title={showPdfDesktop ? 'Hide PDF preview' : 'Show PDF preview'}
              aria-label={showPdfDesktop ? 'Hide PDF preview' : 'Show PDF preview'}
              className="hidden lg:inline-flex"
            >
              {showPdfDesktop ? (
                <PanelRightClose className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <PanelRightOpen className="h-4 w-4" strokeWidth={1.75} />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete application"
              className="text-foreground-secondary hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="truncate text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
              {candidateName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-foreground-secondary">
              <Link to={`/jobs/${app.job_id}`} className="hover:text-primary hover:underline">
                {app.jobs.title}
              </Link>
              <AttributionBadge
                label="Uploaded by"
                person={app.uploader}
                timestamp={app.created_at}
              />
              {app.processing_status !== 'completed' && (
                <ProcessingStatusBadge status={app.processing_status} />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 w-full sm:w-auto">
            <MatchRing
              percentage={app.match_percentage}
              breakdown={breakdown}
              size="md"
            />
            <div className="flex-1 sm:flex-none min-w-[150px]">
              <StatusControl applicationId={app.id} status={app.status} />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet Pane Toggle */}
      <div className="lg:hidden">
        <Tabs
          value={mobilePane}
          onValueChange={(v) => setMobilePane(v as 'review' | 'pdf')}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="review">Review & Evidence</TabsTrigger>
            <TabsTrigger value="pdf">
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Resume PDF
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Region: Split-View Workspace — left human review tabs, right sticky PDF preview */}
      <div
        className={cn(
          'grid grid-cols-1 gap-5 items-start',
          showPdfDesktop && 'lg:grid-cols-12',
        )}
      >
        {/* Left: Structured Review & Evidence */}
        <div
          className={cn(
            'space-y-4 min-w-0',
            showPdfDesktop ? 'lg:col-span-7' : 'max-w-4xl',
            mobilePane === 'pdf' && 'hidden lg:block',
          )}
        >
          <AiNoticeBanner compact />

          <DuplicateAlert
            duplicateOfApplicationId={app.duplicate_of_application_id}
            reason={app.duplicate_reason}
          />

          {app.prompt_injection_flagged && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-status-partial-border bg-status-partial-bg px-3.5 py-2.5 text-xs leading-5 text-status-partial-fg">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="font-semibold">Suspicious instruction-like text detected</p>
                <p className="mt-0.5">
                  The uploaded PDF contained text resembling prompt-injection instructions. It was
                  treated strictly as untrusted data and did not alter evaluation criteria or
                  automatically reject this candidate. Please verify against the original PDF.
                </p>
              </div>
            </div>
          )}

          {app.processing_status === 'failed' && app.processing_error && (
            <ErrorBanner
              title="Resume analysis needs attention"
              message={app.processing_error}
              onRetry={() => void handleRerun()}
            />
          )}

          {app.processing_status === 'processing' && (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-[13px]">
              <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
              <span>Analyzing resume text and matching skills with evidence…</span>
            </div>
          )}

          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="grid w-full grid-cols-2 h-auto sm:inline-flex sm:h-10 sm:w-auto">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="skills">
                Skills ({app.skill_matches.length})
              </TabsTrigger>
              <TabsTrigger value="questions">Interview Qs</TabsTrigger>
              <TabsTrigger value="notes">Notes & Log</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <EvaluationSummary
                summary={app.ai_summary}
                evidence={Array.isArray(app.ai_summary_evidence) ? app.ai_summary_evidence : []}
                model={app.ai_model}
              />
              <ProfileSummaryCard candidate={app.candidates} applicationId={app.id} />
            </TabsContent>

            <TabsContent value="skills">
              <SkillMatchList
                applicationId={app.id}
                matches={app.skill_matches}
                requiredWeightPct={app.jobs.required_weight}
                preferredWeightPct={app.jobs.preferred_weight}
              />
            </TabsContent>

            <TabsContent value="questions">
              <InterviewQuestions applicationId={app.id} />
            </TabsContent>

            <TabsContent value="notes" className="space-y-4">
              <HrNotesCard applicationId={app.id} initialNotes={app.hr_notes} />
              <AuditHistory events={app.audit_events} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Right: Source PDF Preview */}
        <div
          className={cn(
            'min-w-0 lg:sticky lg:top-6',
            showPdfDesktop ? 'lg:col-span-5' : 'lg:hidden',
            mobilePane === 'review' && 'hidden lg:block',
          )}
        >
          <PdfPreviewPane
            storagePath={app.resume_storage_path}
            filename={app.resume_filename}
            sizeBytes={app.resume_size_bytes}
          />
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete candidate application?"
        description="This deletes the uploaded PDF and evaluation record from the shared HR workspace. This action cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

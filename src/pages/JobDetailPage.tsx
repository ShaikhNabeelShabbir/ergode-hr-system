import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Upload,
  MapPin,
  Briefcase,
  Clock,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useDeleteJob, useJob } from '@/hooks/useJobs';
import { useApplications } from '@/hooks/useApplications';
import { PageHeader } from '@/components/layout/PageHeader';
import { JobStatusSelect } from '@/components/jobs/JobStatusSelect';
import { AttributionBadge } from '@/components/shared/AttributionBadge';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CandidateTableSkeleton, JobDetailSkeleton } from '@/components/shared/PageSkeletons';
import { JobFormDialog } from '@/components/jobs/JobFormDialog';
import { SkillWeightEditor } from '@/components/jobs/SkillWeightEditor';
import { ResumeUploadDialog } from '@/components/candidates/ResumeUploadDialog';
import { CandidateTable } from '@/components/candidates/CandidateTable';

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const jobQuery = useJob(id);
  const appsQuery = useApplications(id ? { jobId: id } : undefined);
  const deleteMutation = useDeleteJob();

  const [editOpen, setEditOpen] = React.useState(false);
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const job = jobQuery.data;
  const apps = appsQuery.data ?? [];

  if (jobQuery.isLoading) {
    return <JobDetailSkeleton />;
  }

  if (jobQuery.error || !job) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <ErrorBanner
          title="Job opening not found"
          message={jobQuery.error instanceof Error ? jobQuery.error.message : 'Unable to load job.'}
        />
        <Button asChild variant="outline">
          <Link to="/jobs">Back to Jobs</Link>
        </Button>
      </div>
    );
  }

  const requiredSkills = job.job_skills.filter((s) => s.priority === 'required');
  const preferredSkills = job.job_skills.filter((s) => s.priority === 'preferred');

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(job.id);
      toast.success('Job opening deleted');
      navigate('/jobs', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete job');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        backLink={
          <Link
            to="/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Jobs
          </Link>
        }
        title={job.title}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete job"
              className="text-foreground-secondary hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" />
              Upload Resume
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-foreground-secondary">
        <JobStatusSelect jobId={job.id} jobTitle={job.title} status={job.status} />
        {job.department && (
          <span className="inline-flex items-center gap-1.5">
            <Briefcase className="h-4 w-4 text-foreground-tertiary" strokeWidth={1.75} />
            {job.department}
          </span>
        )}
        {job.location && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-foreground-tertiary" strokeWidth={1.75} />
            {job.location}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Clock className="h-4 w-4 text-foreground-tertiary" strokeWidth={1.75} />
          {job.min_experience_years}+ years min experience
        </span>
        <AttributionBadge
          label="Created by"
          person={job.creator}
          timestamp={job.created_at}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Role Description & Skill Requirements</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="whitespace-pre-line text-[13.5px] leading-6 text-foreground-secondary">
            {job.description}
          </p>

          <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-foreground-tertiary">
                Required Skills ({requiredSkills.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {requiredSkills.length > 0 ? (
                  requiredSkills.map((s) => (
                    <Badge key={s.id} variant="default">
                      {s.skill_name}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-foreground-tertiary">None specified</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-foreground-tertiary">
                Preferred Skills ({preferredSkills.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {preferredSkills.length > 0 ? (
                  preferredSkills.map((s) => (
                    <Badge key={s.id} variant="secondary">
                      {s.skill_name}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-foreground-tertiary">None specified</span>
                )}
              </div>
            </div>
          </div>
          <SkillWeightEditor
            jobId={job.id}
            requiredWeight={job.required_weight}
            preferredWeight={job.preferred_weight}
            hasPreferredSkills={preferredSkills.length > 0}
          />
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
          Applicants ({apps.length})
        </h2>
        {appsQuery.isLoading ? (
          <CandidateTableSkeleton rows={3} />
        ) : apps.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No applicants for this role yet"
            description="Upload a PDF resume to extract candidate details and compare skills against this job's requirements."
            action={
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                Upload Resume
              </Button>
            }
          />
        ) : (
          <CandidateTable applications={apps} hideJobColumn />
        )}
      </div>

      <JobFormDialog open={editOpen} onOpenChange={setEditOpen} job={job} />
      <ResumeUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        defaultJobId={job.id}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete job opening?"
        description="This will remove the job opening and its linked applications from the shared workspace. This action cannot be undone."
        confirmLabel="Delete Job"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

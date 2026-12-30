import * as React from 'react';
import { Link } from 'react-router-dom';
import { Upload, Plus, Briefcase, Users, Clock, CheckCircle2, ArrowRight, type LucideIcon } from 'lucide-react';
import { useJobs } from '@/hooks/useJobs';
import { useApplications } from '@/hooks/useApplications';
import { useAuth } from '@/hooks/useAuth';
import { PageHeader } from '@/components/layout/PageHeader';
import { AiNoticeBanner } from '@/components/shared/AiNoticeBanner';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import {
  CandidateTableSkeleton,
  JobListCompactSkeleton,
} from '@/components/shared/PageSkeletons';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { JobStatusSelect } from '@/components/jobs/JobStatusSelect';
import { AttributionBadge } from '@/components/shared/AttributionBadge';
import { CandidateTable } from '@/components/candidates/CandidateTable';
import { JobFormDialog } from '@/components/jobs/JobFormDialog';
import { ResumeUploadDialog } from '@/components/candidates/ResumeUploadDialog';

export function DashboardPage() {
  const { profile } = useAuth();
  const jobsQuery = useJobs();
  const appsQuery = useApplications();

  const [jobDialogOpen, setJobDialogOpen] = React.useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = React.useState(false);

  const jobs = jobsQuery.data ?? [];
  const apps = appsQuery.data ?? [];

  const openJobsCount = jobs.filter((j) => j.status === 'open').length;
  const pendingReviewCount = apps.filter(
    (a) => a.status === 'new' || a.status === 'in_review',
  ).length;
  const verifiedCount = apps.filter((a) => a.candidates?.is_human_verified).length;

  const firstName = profile?.full_name?.split(' ')[0];
  const loading = jobsQuery.isLoading || appsQuery.isLoading;
  const error = jobsQuery.error || appsQuery.error;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Overview'}
        description="Review candidates, verify extracted resume evidence, and manage open roles."
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              onClick={() => setJobDialogOpen(true)}
              className="flex-1 whitespace-nowrap sm:flex-none"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              New Job
            </Button>
            <Button
              onClick={() => setUploadDialogOpen(true)}
              disabled={jobs.length === 0 && !loading}
              className="flex-1 whitespace-nowrap sm:flex-none"
            >
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              Upload Resume
            </Button>
          </div>
        }
      />

      <AiNoticeBanner />

      {error && (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load workspace overview.'}
          onRetry={() => {
            void jobsQuery.refetch();
            void appsQuery.refetch();
          }}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard label="Open Jobs" value={openJobsCount} icon={Briefcase} loading={loading} />
        <KpiCard label="Applications" value={apps.length} icon={Users} loading={loading} />
        <KpiCard label="Pending Review" value={pendingReviewCount} icon={Clock} loading={loading} />
        <KpiCard label="Human Verified" value={verifiedCount} icon={CheckCircle2} loading={loading} />
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
              Recent Applications
            </h2>
            {apps.length > 0 && (
              <Link
                to="/candidates"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {loading ? (
            <CandidateTableSkeleton rows={4} />
          ) : apps.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No resumes uploaded yet"
              description={
                jobs.length === 0
                  ? 'Create a job opening first, then upload PDF resumes to begin structured, human-reviewed screening.'
                  : 'Upload a synthetic PDF resume to extract candidate details and compare skills with evidence.'
              }
              action={
                jobs.length === 0 ? (
                  <Button onClick={() => setJobDialogOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Create First Job
                  </Button>
                ) : (
                  <Button onClick={() => setUploadDialogOpen(true)}>
                    <Upload className="h-4 w-4" />
                    Upload Resume
                  </Button>
                )
              }
            />
          ) : (
            <CandidateTable applications={apps.slice(0, 6)} compact />
          )}
        </div>

        <div className="space-y-3 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
              Open Roles
            </h2>
            {jobs.length > 0 && (
              <Link
                to="/jobs"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Manage
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {loading ? (
            <JobListCompactSkeleton rows={4} />
          ) : jobs.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No job openings"
              description="Add a role with required skills and experience expectations."
              action={
                <Button variant="outline" onClick={() => setJobDialogOpen(true)}>
                  <Plus className="h-4 w-4" />
                  New Job
                </Button>
              }
              className="py-10"
            />
          ) : (
            <Card>
              <CardHeader className="sr-only">
                <CardTitle>Open Roles</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {jobs.slice(0, 5).map((job) => (
                  <Link
                    key={job.id}
                    to={`/jobs/${job.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-surface-subtle"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-[13.5px] font-medium text-foreground">
                        {job.title}
                      </p>
                      <p className="truncate text-xs text-foreground-tertiary tabular-nums">
                        {job.application_count}{' '}
                        {job.application_count === 1 ? 'applicant' : 'applicants'} ·{' '}
                        {job.job_skills.length} skills
                      </p>
                      <AttributionBadge
                        label="Created by"
                        person={job.creator}
                        timestamp={job.created_at}
                      />
                    </div>
                    <JobStatusSelect jobId={job.id} jobTitle={job.title} status={job.status} />
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <JobFormDialog open={jobDialogOpen} onOpenChange={setJobDialogOpen} />
      <ResumeUploadDialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen} />
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  loading,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  loading: boolean;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground-secondary">{label}</p>
        <Icon className="h-4 w-4 text-foreground-tertiary shrink-0" strokeWidth={1.75} />
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-14" />
      ) : (
        <p className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-foreground tabular-nums sm:text-[28px]">
          {value}
        </p>
      )}
    </Card>
  );
}

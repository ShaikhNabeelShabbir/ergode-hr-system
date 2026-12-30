import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Upload, Users } from 'lucide-react';
import { useJobs } from '@/hooks/useJobs';
import { useApplications } from '@/hooks/useApplications';
import { PageHeader } from '@/components/layout/PageHeader';
import { AiNoticeBanner } from '@/components/shared/AiNoticeBanner';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { CandidateTableSkeleton } from '@/components/shared/PageSkeletons';
import { CandidateFilters } from '@/components/candidates/CandidateFilters';
import { CandidateTable } from '@/components/candidates/CandidateTable';
import { ResumeUploadDialog } from '@/components/candidates/ResumeUploadDialog';
import type { CandidateFiltersState } from '@/types/domain';
import type { ApplicationStatus } from '@/types/database';

export function CandidatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [uploadOpen, setUploadOpen] = React.useState(false);

  const filters: CandidateFiltersState = {
    search: searchParams.get('q') ?? '',
    jobId: searchParams.get('job') ?? 'all',
    status: (searchParams.get('status') as ApplicationStatus | 'all') ?? 'all',
    skill: searchParams.get('skill') ?? 'all',
  };

  const setFilters = (next: CandidateFiltersState) => {
    const params = new URLSearchParams();
    if (next.search.trim()) params.set('q', next.search);
    if (next.jobId !== 'all') params.set('job', next.jobId);
    if (next.status !== 'all') params.set('status', next.status);
    if (next.skill !== 'all') params.set('skill', next.skill);
    setSearchParams(params, { replace: true });
  };

  const jobsQuery = useJobs();
  const allAppsQuery = useApplications();
  const deferredSearch = React.useDeferredValue(filters.search);
  const queryFilters = React.useMemo(
    () => ({ ...filters, search: deferredSearch }),
    [filters, deferredSearch],
  );
  const filteredQuery = useApplications(queryFilters);

  const jobs = jobsQuery.data ?? [];
  const apps = filteredQuery.data ?? [];

  // Aggregate unique skills across extracted candidate skills and job requirements
  const availableSkills = React.useMemo(() => {
    const set = new Set<string>();
    for (const j of jobs) {
      for (const s of j.job_skills) set.add(s.skill_name);
    }
    for (const a of allAppsQuery.data ?? []) {
      for (const s of a.candidates?.extracted_skills ?? []) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [jobs, allAppsQuery.data]);

  const hasFilters =
    filters.search !== '' ||
    filters.jobId !== 'all' ||
    filters.status !== 'all' ||
    filters.skill !== 'all';

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Candidates"
        description="Search and filter applicants by job, skills, and application status."
        actions={
          <Button onClick={() => setUploadOpen(true)} disabled={jobs.length === 0}>
            <Upload className="h-4 w-4" strokeWidth={1.75} />
            Upload Resume
          </Button>
        }
      />

      <AiNoticeBanner compact />

      <CandidateFilters
        filters={filters}
        onChange={setFilters}
        jobs={jobs}
        availableSkills={availableSkills}
      />

      {filteredQuery.error && (
        <ErrorBanner
          message={
            filteredQuery.error instanceof Error
              ? filteredQuery.error.message
              : 'Unable to load candidates.'
          }
          onRetry={() => void filteredQuery.refetch()}
        />
      )}

      {filteredQuery.isLoading ? (
        <CandidateTableSkeleton rows={6} />
      ) : apps.length === 0 ? (
        <EmptyState
          icon={Users}
          title={hasFilters ? 'No matching candidates' : 'No candidates yet'}
          description={
            hasFilters
              ? 'No applicants match the selected search and filters.'
              : 'Upload a PDF resume against a job opening to extract details and begin human review.'
          }
          action={
            hasFilters ? (
              <Button
                variant="outline"
                onClick={() =>
                  setFilters({ search: '', jobId: 'all', status: 'all', skill: 'all' })
                }
              >
                Clear Filters
              </Button>
            ) : (
              <Button onClick={() => setUploadOpen(true)} disabled={jobs.length === 0}>
                <Upload className="h-4 w-4" />
                Upload Resume
              </Button>
            )
          }
        />
      ) : (
        <CandidateTable applications={apps} />
      )}

      <ResumeUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}

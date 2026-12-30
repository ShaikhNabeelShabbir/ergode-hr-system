import * as React from 'react';
import { Plus, Briefcase, Search } from 'lucide-react';
import { useJobs } from '@/hooks/useJobs';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { JobCardsSkeleton } from '@/components/shared/PageSkeletons';
import { JobCard } from '@/components/jobs/JobCard';
import { JobFormDialog } from '@/components/jobs/JobFormDialog';

export function JobsPage() {
  const { data: jobs = [], isLoading, error, refetch } = useJobs();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((j) =>
      [j.title, j.department, j.location, ...j.job_skills.map((s) => s.skill_name)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [jobs, search]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Job Openings"
        description="Define required and preferred skills to ground resume comparisons."
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            New Job
          </Button>
        }
      />

      {jobs.length > 0 && (
        <div className="relative max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-tertiary"
            strokeWidth={1.75}
          />
          <Input
            placeholder="Filter jobs by title or skill…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      )}

      {error && (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load job openings.'}
          onRetry={() => void refetch()}
        />
      )}

      {isLoading ? (
        <JobCardsSkeleton count={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={jobs.length === 0 ? 'No job openings yet' : 'No matching jobs'}
          description={
            jobs.length === 0
              ? 'Create your first job opening with required skills and experience so HR can upload and screen PDF resumes.'
              : 'Try adjusting your search query.'
          }
          action={
            jobs.length === 0 ? (
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Job Opening
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setSearch('')}>
                Clear Search
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}

      <JobFormDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}

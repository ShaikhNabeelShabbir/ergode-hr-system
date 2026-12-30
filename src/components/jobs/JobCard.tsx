import { Link } from 'react-router-dom';
import { MapPin, Users, Briefcase, Clock } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { JobStatusSelect } from '@/components/jobs/JobStatusSelect';
import { AttributionBadge } from '@/components/shared/AttributionBadge';
import type { JobWithMeta } from '@/types/domain';

const EMP_LABEL: Record<string, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
};

/**
 * Job summary card used on `/jobs`.
 * Displays metadata, skill counts, applicant count, creator attribution, and an
 * inline status dropdown (`JobStatusSelect`) that stops click propagation.
 */
export function JobCard({ job }: { job: JobWithMeta }) {
  const requiredCount = job.job_skills.filter((s) => s.priority === 'required').length;
  const preferredCount = job.job_skills.filter((s) => s.priority === 'preferred').length;

  return (
    <Link to={`/jobs/${job.id}`} className="group block focus-visible:outline-none">
      <Card className="h-full transition-all duration-150 hover:border-border-strong hover:shadow-card-hover group-focus-visible:ring-2 group-focus-visible:ring-ring/40">
        <CardContent className="flex h-full flex-col gap-4 p-5 pt-5 sm:p-5 sm:pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-foreground group-hover:text-primary transition-colors">
                {job.title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-secondary">
                {job.department && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5 text-foreground-tertiary" strokeWidth={1.75} />
                    {job.department}
                  </span>
                )}
                {job.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-foreground-tertiary" strokeWidth={1.75} />
                    {job.location}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-foreground-tertiary" strokeWidth={1.75} />
                  {job.min_experience_years}+ yrs · {EMP_LABEL[job.employment_type] ?? job.employment_type}
                </span>
              </div>
            </div>
            <JobStatusSelect jobId={job.id} jobTitle={job.title} status={job.status} />
          </div>

          <p className="line-clamp-2 text-[13px] leading-5 text-foreground-secondary">
            {job.description}
          </p>

          <div className="mt-auto space-y-3 border-t border-border pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">
                  <span className="tabular-nums">{requiredCount}</span> required
                </Badge>
                {preferredCount > 0 && (
                  <Badge variant="secondary">
                    <span className="tabular-nums">{preferredCount}</span> preferred
                  </Badge>
                )}
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary tabular-nums">
                <Users className="h-3.5 w-3.5 text-foreground-tertiary" strokeWidth={1.75} />
                {job.application_count} {job.application_count === 1 ? 'applicant' : 'applicants'}
              </span>
            </div>

            <AttributionBadge
              label="Created by"
              person={job.creator}
              timestamp={job.created_at}
            />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

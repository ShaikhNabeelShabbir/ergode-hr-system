import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { APPLICATION_STATUS_OPTIONS } from '@/components/shared/StatusBadge';
import type { CandidateFiltersState, JobWithMeta } from '@/types/domain';
import type { ApplicationStatus } from '@/types/database';

interface CandidateFiltersProps {
  filters: CandidateFiltersState;
  onChange: (next: CandidateFiltersState) => void;
  jobs: JobWithMeta[];
  availableSkills: string[];
  hideJobFilter?: boolean;
}

export function CandidateFilters({
  filters,
  onChange,
  jobs,
  availableSkills,
  hideJobFilter = false,
}: CandidateFiltersProps) {
  const hasActive =
    filters.search.trim() !== '' ||
    (!hideJobFilter && filters.jobId !== 'all') ||
    filters.status !== 'all' ||
    filters.skill !== 'all';

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 shadow-card sm:p-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-tertiary"
            strokeWidth={1.75}
          />
          <Input
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Search name, email, role, or skill…"
            className="pl-9"
            aria-label="Search candidates"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 xl:flex xl:shrink-0 xl:items-center">
          {!hideJobFilter && (
            <Select
              value={filters.jobId}
              onValueChange={(v) => onChange({ ...filters, jobId: v })}
            >
              <SelectTrigger className="w-full xl:w-[180px]" aria-label="Filter by job">
                <SelectValue placeholder="All Jobs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Jobs</SelectItem>
                {jobs.map((j) => (
                  <SelectItem key={j.id} value={j.id}>
                    {j.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select
            value={filters.skill}
            onValueChange={(v) => onChange({ ...filters, skill: v })}
          >
            <SelectTrigger className="w-full xl:w-[155px]" aria-label="Filter by skill">
              <SelectValue placeholder="All Skills" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Skills</SelectItem>
              {availableSkills.map((skill) => (
                <SelectItem key={skill} value={skill}>
                  {skill}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={filters.status}
            onValueChange={(v) =>
              onChange({ ...filters, status: v as ApplicationStatus | 'all' })
            }
          >
            <SelectTrigger className="w-full xl:w-[150px]" aria-label="Filter by status">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {APPLICATION_STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onChange({
                  search: '',
                  jobId: hideJobFilter ? filters.jobId : 'all',
                  status: 'all',
                  skill: 'all',
                })
              }
              className="justify-center text-foreground-secondary sm:col-span-3 xl:col-span-1 xl:w-auto shrink-0"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              Clear filters
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

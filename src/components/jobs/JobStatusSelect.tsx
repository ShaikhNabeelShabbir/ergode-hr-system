import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUpdateJobStatus } from '@/hooks/useJobs';
import { cn } from '@/lib/utils';
import type { JobStatus } from '@/types/database';

const JOB_STATUS_OPTIONS: {
  value: JobStatus;
  label: string;
  dotClass: string;
  triggerClass: string;
}[] = [
  {
    value: 'open',
    label: 'Open',
    dotClass: 'bg-status-matched-fg',
    triggerClass:
      'border-status-matched-border bg-status-matched-bg text-status-matched-fg hover:brightness-95',
  },
  {
    value: 'paused',
    label: 'Paused',
    dotClass: 'bg-status-partial-fg',
    triggerClass:
      'border-status-partial-border bg-status-partial-bg text-status-partial-fg hover:brightness-95',
  },
  {
    value: 'closed',
    label: 'Closed',
    dotClass: 'bg-foreground-tertiary',
    triggerClass: 'border-border bg-secondary text-foreground-secondary hover:bg-secondary/80',
  },
];

interface JobStatusSelectProps {
  jobId: string;
  jobTitle?: string;
  status: JobStatus;
  className?: string;
}

/**
 * Inline status selector allowing HR users to switch a job between Open,
 * Paused, and Closed directly from Jobs cards or Job Detail without opening
 * the Edit Job dialog.
 */
export function JobStatusSelect({ jobId, jobTitle, status, className }: JobStatusSelectProps) {
  const mutation = useUpdateJobStatus();
  const current = JOB_STATUS_OPTIONS.find((o) => o.value === status) ?? JOB_STATUS_OPTIONS[0];

  const handleChange = async (next: JobStatus) => {
    if (next === status) return;
    try {
      await mutation.mutateAsync({ jobId, status: next });
      const label = JOB_STATUS_OPTIONS.find((o) => o.value === next)?.label ?? next;
      toast.success(jobTitle ? `${jobTitle} marked as ${label}` : `Job marked as ${label}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update job status');
    }
  };

  return (
    <div
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn('shrink-0', className)}
    >
      <Select
        value={status}
        onValueChange={(v) => void handleChange(v as JobStatus)}
        disabled={mutation.isPending}
      >
        <SelectTrigger
          aria-label="Change job status"
          className={cn(
            'h-7 w-auto min-w-[92px] gap-1.5 rounded-full border px-2.5 py-0 text-xs font-medium shadow-none transition-all',
            current.triggerClass,
          )}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', current.dotClass)} />
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {JOB_STATUS_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              <span className="inline-flex items-center gap-2">
                <span className={cn('h-2 w-2 rounded-full', opt.dotClass)} />
                {opt.label}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { ApplicationStatus, JobStatus, ProcessingStatus } from '@/types/database';

const APPLICATION_STATUS_MAP: Record<
  ApplicationStatus,
  { label: string; variant: BadgeProps['variant'] }
> = {
  new: { label: 'New', variant: 'info' },
  in_review: { label: 'In Review', variant: 'partial' },
  interview: { label: 'Interview', variant: 'interview' },
  shortlisted: { label: 'Shortlisted', variant: 'matched' },
  on_hold: { label: 'On Hold', variant: 'partial' },
  not_proceeding: { label: 'Not Proceeding', variant: 'secondary' },
};

const JOB_STATUS_MAP: Record<JobStatus, { label: string; variant: BadgeProps['variant'] }> = {
  open: { label: 'Open', variant: 'matched' },
  paused: { label: 'Paused', variant: 'partial' },
  closed: { label: 'Closed', variant: 'secondary' },
};

const PROCESSING_STATUS_MAP: Record<
  ProcessingStatus,
  { label: string; variant: BadgeProps['variant'] }
> = {
  pending: { label: 'Pending Analysis', variant: 'info' },
  processing: { label: 'Analyzing…', variant: 'default' },
  completed: { label: 'AI Reviewed', variant: 'matched' },
  failed: { label: 'Analysis Failed', variant: 'missing' },
};

export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'in_review', label: 'In Review' },
  { value: 'interview', label: 'Interview' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'not_proceeding', label: 'Not Proceeding' },
];

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const cfg = APPLICATION_STATUS_MAP[status] ?? APPLICATION_STATUS_MAP.new;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const cfg = JOB_STATUS_MAP[status] ?? JOB_STATUS_MAP.open;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ProcessingStatusBadge({ status }: { status: ProcessingStatus }) {
  const cfg = PROCESSING_STATUS_MAP[status] ?? PROCESSING_STATUS_MAP.pending;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

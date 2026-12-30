import { Link } from 'react-router-dom';
import { CheckCircle2, Sparkles, ChevronRight, Copy } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  ApplicationStatusBadge,
  ProcessingStatusBadge,
} from '@/components/shared/StatusBadge';
import { MatchRing } from '@/components/shared/MatchRing';
import { AttributionBadge } from '@/components/shared/AttributionBadge';
import { formatRelativeDate, getInitials } from '@/lib/utils';
import type { ApplicationListItem } from '@/types/domain';

function summarizeMatches(app: ApplicationListItem) {
  const matched = app.skill_matches.filter((m) => m.status === 'matched').length;
  const partial = app.skill_matches.filter((m) => m.status === 'partial').length;
  const missing = app.skill_matches.filter((m) => m.status === 'missing').length;
  return { matched, partial, missing, total: matched + partial + missing };
}

export function CandidateTable({
  applications,
  hideJobColumn = false,
  compact = false,
}: {
  applications: ApplicationListItem[];
  hideJobColumn?: boolean;
  compact?: boolean;
}) {
  return (
    <>
      {/* Desktop / Tablet Table */}
      <Card className="hidden overflow-hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Candidate</TableHead>
              {!hideJobColumn && !compact && <TableHead>Job Opening</TableHead>}
              {!compact && <TableHead>Skill Alignment</TableHead>}
              <TableHead>Match %</TableHead>
              <TableHead>Review</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-8" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {applications.map((app) => {
              const name = app.candidates?.full_name || app.resume_filename;
              const stats = summarizeMatches(app);
              return (
                <TableRow key={app.id} className="group">
                  <TableCell>
                    <Link
                      to={`/candidates/${app.id}`}
                      className="flex items-center gap-3 focus-visible:outline-none"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground-secondary">
                        {getInitials(name)}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="flex items-center gap-1.5 truncate text-[13.5px] font-medium text-foreground group-hover:text-primary transition-colors">
                          <span className="truncate">{name}</span>
                          {app.duplicate_of_application_id && (
                            <span
                              title={app.duplicate_reason ?? 'Possible duplicate resume'}
                              className="inline-flex shrink-0 items-center text-status-partial-fg"
                            >
                              <Copy className="h-3 w-3" strokeWidth={2} />
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-foreground-tertiary">
                          {compact
                            ? app.jobs?.title ?? app.candidates?.email ?? formatRelativeDate(app.created_at)
                            : app.candidates?.email || app.candidates?.current_title || formatRelativeDate(app.created_at)}
                        </p>
                        <AttributionBadge
                          label="Uploaded by"
                          person={app.uploader}
                          timestamp={app.created_at}
                        />
                      </div>
                    </Link>
                  </TableCell>

                  {!hideJobColumn && !compact && (
                    <TableCell>
                      <span className="text-[13px] text-foreground-secondary line-clamp-1">
                        {app.jobs?.title ?? '—'}
                      </span>
                    </TableCell>
                  )}

                  {!compact && (
                    <TableCell>
                      {app.processing_status === 'completed' && stats.total > 0 ? (
                        <div className="flex items-center gap-2 text-xs tabular-nums whitespace-nowrap">
                          <span className="text-status-matched-fg font-medium">
                            {stats.matched} matched
                          </span>
                          <span className="text-foreground-tertiary">·</span>
                          <span className="text-status-partial-fg font-medium">
                            {stats.partial} partial
                          </span>
                          <span className="text-foreground-tertiary">·</span>
                          <span className="text-status-missing-fg font-medium">
                            {stats.missing} missing
                          </span>
                        </div>
                      ) : (
                        <ProcessingStatusBadge status={app.processing_status} />
                      )}
                    </TableCell>
                  )}

                  <TableCell>
                    <MatchRing
                      percentage={app.match_percentage}
                      size="sm"
                      breakdown={
                        stats.total > 0
                          ? `${stats.matched} matched, ${stats.partial} partial, ${stats.missing} missing`
                          : undefined
                      }
                    />
                  </TableCell>

                  <TableCell>
                    {app.candidates?.is_human_verified ? (
                      <Badge variant="matched">
                        <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                        Verified
                      </Badge>
                    ) : (
                      <Badge variant="info">
                        <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                        AI Draft
                      </Badge>
                    )}
                  </TableCell>

                  <TableCell>
                    <ApplicationStatusBadge status={app.status} />
                  </TableCell>

                  <TableCell className="text-right">
                    <Link
                      to={`/candidates/${app.id}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-foreground-tertiary transition-colors hover:bg-accent hover:text-foreground"
                      aria-label={`Review ${name}`}
                    >
                      <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      {/* Mobile Stacked Cards */}
      <div className="space-y-3 md:hidden">
        {applications.map((app) => {
          const name = app.candidates?.full_name || app.resume_filename;
          const stats = summarizeMatches(app);
          return (
            <Link key={app.id} to={`/candidates/${app.id}`} className="block">
              <Card className="p-4 transition-colors active:bg-surface-subtle">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground-secondary">
                      {getInitials(name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{name}</p>
                      {!hideJobColumn && (
                        <p className="truncate text-xs text-foreground-secondary">
                          {app.jobs?.title ?? '—'}
                        </p>
                      )}
                    </div>
                  </div>
                  <MatchRing percentage={app.match_percentage} size="sm" />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ApplicationStatusBadge status={app.status} />
                  {app.candidates?.is_human_verified ? (
                    <Badge variant="matched">
                      <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                      Verified
                    </Badge>
                  ) : (
                    <Badge variant="info">
                      <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                      AI Draft
                    </Badge>
                  )}
                  {app.duplicate_of_application_id && (
                    <Badge variant="partial">
                      <Copy className="h-3 w-3" strokeWidth={2} />
                      Possible Duplicate
                    </Badge>
                  )}
                  {app.processing_status !== 'completed' && (
                    <ProcessingStatusBadge status={app.processing_status} />
                  )}
                </div>

                {app.processing_status === 'completed' && stats.total > 0 && (
                  <p className="mt-2.5 text-xs text-foreground-secondary tabular-nums">
                    <span className="text-status-matched-fg font-medium">
                      {stats.matched} matched
                    </span>
                    {' · '}
                    <span className="text-status-partial-fg font-medium">
                      {stats.partial} partial
                    </span>
                    {' · '}
                    <span className="text-status-missing-fg font-medium">
                      {stats.missing} missing
                    </span>
                  </p>
                )}

                <div className="mt-2.5 border-t border-border pt-2">
                  <AttributionBadge
                    label="Uploaded by"
                    person={app.uploader}
                    timestamp={app.created_at}
                  />
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </>
  );
}

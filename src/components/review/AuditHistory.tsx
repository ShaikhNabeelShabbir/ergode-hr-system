import { History, Upload, Sparkles, Pencil, ArrowRightLeft, MessageSquareText } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatRelativeDate } from '@/lib/utils';
import type { AuditEvent } from '@/types/database';

type EventRow = AuditEvent & {
  profiles?: { full_name: string | null; email: string | null } | null;
};

function describeEvent(e: EventRow): { label: string; detail: string; icon: typeof History } {
  const meta = e.metadata ?? {};
  switch (e.event_type) {
    case 'resume_uploaded':
      return {
        label: 'Resume uploaded',
        detail: typeof meta.filename === 'string' ? meta.filename : 'PDF stored privately',
        icon: Upload,
      };
    case 'ai_screened':
      return {
        label: 'AI analysis completed',
        detail: [
          typeof meta.model === 'string' ? meta.model : null,
          typeof meta.match_percentage === 'number' ? `${Math.round(meta.match_percentage)}% alignment` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        icon: Sparkles,
      };
    case 'field_corrected':
      return {
        label: 'Profile verified & updated by HR',
        detail: 'Extracted details edited manually',
        icon: Pencil,
      };
    case 'skill_overridden':
      return {
        label: `Skill overridden: ${String(meta.skill ?? '')}`,
        detail: `${String(meta.from ?? '')} → ${String(meta.to ?? '')}`,
        icon: Pencil,
      };
    case 'questions_generated':
      return {
        label: 'Interview questions generated',
        detail: [
          typeof meta.count === 'number' ? `${meta.count} questions` : null,
          typeof meta.model === 'string' ? meta.model : null,
        ]
          .filter(Boolean)
          .join(' · '),
        icon: MessageSquareText,
      };
    case 'status_changed':
      return {
        label: 'Application status changed',
        detail: `${String(meta.from ?? '').replace('_', ' ')} → ${String(meta.to ?? '').replace('_', ' ')}`,
        icon: ArrowRightLeft,
      };
    default:
      return { label: e.event_type.replace(/_/g, ' '), detail: '', icon: History };
  }
}

export function AuditHistory({ events }: { events: EventRow[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <History className="h-4 w-4 text-foreground-secondary" strokeWidth={1.75} />
          Review Timeline
        </CardTitle>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-[13px] text-foreground-tertiary">No activity recorded yet.</p>
        ) : (
          <ol className="space-y-3">
            {events.map((event) => {
              const info = describeEvent(event);
              const Icon = info.icon;
              const actor =
                event.profiles?.full_name || event.profiles?.email || 'HR workspace';
              return (
                <li key={event.id} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-subtle text-foreground-secondary">
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0 flex-1 text-[13px]">
                    <p className="font-medium text-foreground">{info.label}</p>
                    {info.detail && (
                      <p className="text-xs text-foreground-secondary capitalize">{info.detail}</p>
                    )}
                    <p className="mt-0.5 text-[11px] text-foreground-tertiary">
                      {actor} · {formatRelativeDate(event.created_at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

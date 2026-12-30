import * as React from 'react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { APPLICATION_STATUS_OPTIONS } from '@/components/shared/StatusBadge';
import { useUpdateApplicationStatus, useUpdateHrNotes } from '@/hooks/useCandidateDetail';
import type { ApplicationStatus } from '@/types/database';

export function StatusControl({
  applicationId,
  status,
}: {
  applicationId: string;
  status: ApplicationStatus;
}) {
  const statusMutation = useUpdateApplicationStatus(applicationId);

  const handleChange = async (next: ApplicationStatus) => {
    if (next === status) return;
    try {
      await statusMutation.mutateAsync({ status: next, previousStatus: status });
      toast.success('Application status updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update status');
    }
  };

  return (
    <Select
      value={status}
      onValueChange={(v) => void handleChange(v as ApplicationStatus)}
      disabled={statusMutation.isPending}
    >
      <SelectTrigger className="w-full sm:w-[172px] h-9 text-[13px]" aria-label="Application status">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {APPLICATION_STATUS_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function HrNotesCard({
  applicationId,
  initialNotes,
}: {
  applicationId: string;
  initialNotes: string | null;
}) {
  const notesMutation = useUpdateHrNotes(applicationId);
  const [notes, setNotes] = React.useState(initialNotes ?? '');

  React.useEffect(() => {
    setNotes(initialNotes ?? '');
  }, [initialNotes]);

  const dirty = notes !== (initialNotes ?? '');

  const handleSave = async () => {
    try {
      await notesMutation.mutateAsync(notes);
      toast.success('HR notes saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save notes');
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>Private HR Notes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          rows={4}
          placeholder="Record interview impressions, follow-up questions, or hiring panel observations…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!dirty || notesMutation.isPending}
          >
            {notesMutation.isPending ? 'Saving…' : 'Save Notes'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

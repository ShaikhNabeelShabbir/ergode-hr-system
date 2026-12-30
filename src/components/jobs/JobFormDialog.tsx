import * as React from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { jobFormSchema } from '@/lib/validators';
import { useCreateJob, useUpdateJob } from '@/hooks/useJobs';
import type { JobFormInput, JobWithMeta } from '@/types/domain';
import type { EmploymentType, JobStatus, SkillPriority } from '@/types/database';

interface JobFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job?: JobWithMeta | null;
  onSaved?: (saved: JobWithMeta) => void;
}

export function JobFormDialog({ open, onOpenChange, job, onSaved }: JobFormDialogProps) {
  const isEdit = Boolean(job);
  const createJob = useCreateJob();
  const updateJob = useUpdateJob();
  const pending = createJob.isPending || updateJob.isPending;

  const [title, setTitle] = React.useState('');
  const [department, setDepartment] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [employmentType, setEmploymentType] = React.useState<EmploymentType>('full_time');
  const [minExp, setMinExp] = React.useState('2');
  const [status, setStatus] = React.useState<JobStatus>('open');
  const [description, setDescription] = React.useState('');
  const [skills, setSkills] = React.useState<{ skill_name: string; priority: SkillPriority }[]>([]);
  const [skillDraft, setSkillDraft] = React.useState('');
  const [skillPriority, setSkillPriority] = React.useState<SkillPriority>('required');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSkillDraft('');
    if (job) {
      setTitle(job.title);
      setDepartment(job.department ?? '');
      setLocation(job.location ?? '');
      setEmploymentType(job.employment_type);
      setMinExp(String(job.min_experience_years ?? 0));
      setStatus(job.status);
      setDescription(job.description);
      setSkills(
        job.job_skills.map((s) => ({ skill_name: s.skill_name, priority: s.priority })),
      );
    } else {
      setTitle('');
      setDepartment('');
      setLocation('');
      setEmploymentType('full_time');
      setMinExp('2');
      setStatus('open');
      setDescription('');
      setSkills([]);
    }
  }, [open, job]);

  const addSkill = () => {
    const cleaned = skillDraft.trim();
    if (!cleaned) return;
    // Allow comma-separated quick entry
    const incoming = cleaned
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setSkills((prev) => {
      const next = [...prev];
      for (const name of incoming) {
        const idx = next.findIndex((s) => s.skill_name.toLowerCase() === name.toLowerCase());
        if (idx >= 0) {
          next[idx] = { ...next[idx], priority: skillPriority };
        } else {
          next.push({ skill_name: name, priority: skillPriority });
        }
      }
      return next;
    });
    setSkillDraft('');
  };

  const removeSkill = (name: string) => {
    setSkills((prev) => prev.filter((s) => s.skill_name !== name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const candidatePayload: JobFormInput = {
      title,
      department,
      location,
      employment_type: employmentType,
      min_experience_years: Number(minExp || 0),
      description,
      status,
      skills,
    };

    const parsed = jobFormSchema.safeParse(candidatePayload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Please check all required fields.');
      return;
    }

    try {
      const saved = isEdit && job
        ? await updateJob.mutateAsync({ jobId: job.id, input: parsed.data })
        : await createJob.mutateAsync(parsed.data);
      toast.success(isEdit ? 'Job opening updated' : 'Job opening created');
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save job opening.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Job Opening' : 'Create Job Opening'}</DialogTitle>
          <DialogDescription>
            Define required and preferred skills so resumes can be compared transparently with evidence.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-status-missing-border bg-status-missing-bg px-3.5 py-2.5 text-xs text-status-missing-fg">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="job-title">Job Title *</Label>
              <Input
                id="job-title"
                placeholder="e.g. Senior Frontend Engineer"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="job-dept">Department</Label>
              <Input
                id="job-dept"
                placeholder="e.g. Engineering"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="job-loc">Location</Label>
              <Input
                id="job-loc"
                placeholder="e.g. Remote / Mumbai"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="job-type">Employment Type</Label>
              <Select
                value={employmentType}
                onValueChange={(v) => setEmploymentType(v as EmploymentType)}
              >
                <SelectTrigger id="job-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full_time">Full-time</SelectItem>
                  <SelectItem value="part_time">Part-time</SelectItem>
                  <SelectItem value="contract">Contract</SelectItem>
                  <SelectItem value="internship">Internship</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="job-exp">Min Exp (yrs)</Label>
                <Input
                  id="job-exp"
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={minExp}
                  onChange={(e) => setMinExp(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="job-status">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as JobStatus)}>
                  <SelectTrigger id="job-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="job-desc">Role Description *</Label>
            <Textarea
              id="job-desc"
              rows={4}
              placeholder="Summarize core responsibilities, domain context, and expectations..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border border-border bg-surface-subtle p-4">
            <div className="space-y-0.5">
              <Label htmlFor="skill-input">Skill Requirements *</Label>
              <p className="text-xs text-foreground-tertiary">
                Add one skill or comma-separated list (e.g. React, TypeScript, Tailwind CSS).
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="skill-input"
                placeholder="Type a skill and press Enter"
                value={skillDraft}
                onChange={(e) => setSkillDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                className="flex-1"
              />
              <div className="flex gap-2 shrink-0">
                <Select
                  value={skillPriority}
                  onValueChange={(v) => setSkillPriority(v as SkillPriority)}
                >
                  <SelectTrigger className="flex-1 sm:w-[128px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="required">Required</SelectItem>
                    <SelectItem value="preferred">Preferred</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="button" variant="outline" onClick={addSkill} className="shrink-0">
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  Add
                </Button>
              </div>
            </div>

            {skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {skills.map((skill) => (
                  <Badge
                    key={skill.skill_name}
                    variant={skill.priority === 'required' ? 'default' : 'secondary'}
                    className="gap-1.5 pr-1.5"
                  >
                    <span>{skill.skill_name}</span>
                    <span className="opacity-65 text-[10px] uppercase">
                      {skill.priority === 'required' ? 'req' : 'pref'}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSkill(skill.skill_name)}
                      className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                      aria-label={`Remove ${skill.skill_name}`}
                    >
                      <X className="h-3 w-3" strokeWidth={2} />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs italic text-foreground-tertiary">No skills added yet.</p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Job'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import * as React from 'react';
import {
  Mail,
  Phone,
  MapPin,
  Briefcase,
  GraduationCap,
  Pencil,
  CheckCircle2,
  Sparkles,
  X,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { candidateEditSchema } from '@/lib/validators';
import { useUpdateCandidateFields } from '@/hooks/useCandidateDetail';
import type { Candidate } from '@/types/database';

interface ProfileSummaryCardProps {
  candidate: Candidate;
  applicationId: string;
}

export function ProfileSummaryCard({ candidate, applicationId }: ProfileSummaryCardProps) {
  const updateMutation = useUpdateCandidateFields(candidate.id, applicationId);
  const [editing, setEditing] = React.useState(false);

  const [fullName, setFullName] = React.useState(candidate.full_name ?? '');
  const [currentTitle, setCurrentTitle] = React.useState(candidate.current_title ?? '');
  const [email, setEmail] = React.useState(candidate.email ?? '');
  const [phone, setPhone] = React.useState(candidate.phone ?? '');
  const [location, setLocation] = React.useState(candidate.location ?? '');
  const [yearsExp, setYearsExp] = React.useState(
    candidate.years_experience !== null && candidate.years_experience !== undefined
      ? String(candidate.years_experience)
      : '',
  );
  const [education, setEducation] = React.useState(candidate.education_summary ?? '');
  const [skills, setSkills] = React.useState<string[]>(candidate.extracted_skills ?? []);
  const [skillDraft, setSkillDraft] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    setFullName(candidate.full_name ?? '');
    setCurrentTitle(candidate.current_title ?? '');
    setEmail(candidate.email ?? '');
    setPhone(candidate.phone ?? '');
    setLocation(candidate.location ?? '');
    setYearsExp(
      candidate.years_experience !== null && candidate.years_experience !== undefined
        ? String(candidate.years_experience)
        : '',
    );
    setEducation(candidate.education_summary ?? '');
    setSkills(candidate.extracted_skills ?? []);
  }, [candidate]);

  const addSkill = () => {
    const cleaned = skillDraft.trim();
    if (!cleaned) return;
    if (!skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
      setSkills((prev) => [...prev, cleaned]);
    }
    setSkillDraft('');
  };

  // Region: Validate edited candidate details with Zod & mark Human Verified
  const handleSave = async () => {
    setErrorMsg(null);
    const parsedExp = yearsExp.trim() === '' ? null : Number(yearsExp);
    const parsed = candidateEditSchema.safeParse({
      full_name: fullName,
      email,
      phone,
      location,
      years_experience: Number.isNaN(parsedExp) ? null : parsedExp,
      current_title: currentTitle,
      education_summary: education,
      extracted_skills: skills,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Please review the entered fields.');
      return;
    }

    try {
      await updateMutation.mutateAsync(parsed.data);
      setEditing(false);
      toast.success('Candidate profile updated and marked Human-Verified');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save changes.');
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>Extracted Profile</CardTitle>
            {candidate.is_human_verified ? (
              <Badge variant="matched">
                <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                Human Verified
              </Badge>
            ) : (
              <Badge variant="info">
                <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                AI Extracted
              </Badge>
            )}
          </div>
          {!editing && (
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              Edit Fields
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {editing ? (
          <div className="space-y-4">
            {errorMsg && (
              <div className="rounded-xl border border-status-missing-border bg-status-missing-bg px-3 py-2 text-xs text-status-missing-fg">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cand-name">Full Name</Label>
                <Input
                  id="cand-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cand-title">Current Title</Label>
                <Input
                  id="cand-title"
                  value={currentTitle}
                  onChange={(e) => setCurrentTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cand-email">Email</Label>
                <Input
                  id="cand-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cand-phone">Phone</Label>
                <Input
                  id="cand-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cand-location">Location</Label>
                <Input
                  id="cand-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cand-exp">Total Experience (years)</Label>
                <Input
                  id="cand-exp"
                  type="number"
                  step="0.5"
                  min="0"
                  max="80"
                  value={yearsExp}
                  onChange={(e) => setYearsExp(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cand-edu">Education</Label>
              <Textarea
                id="cand-edu"
                rows={2}
                value={education}
                onChange={(e) => setEducation(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cand-skill-add">Extracted Skills</Label>
              <div className="flex gap-2">
                <Input
                  id="cand-skill-add"
                  placeholder="Add a skill…"
                  value={skillDraft}
                  onChange={(e) => setSkillDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={addSkill}>
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {skills.map((skill) => (
                  <Badge key={skill} variant="secondary" className="gap-1 pr-1.5">
                    {skill}
                    <button
                      type="button"
                      onClick={() => setSkills((p) => p.filter((s) => s !== skill))}
                      className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                      aria-label={`Remove ${skill}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing(false);
                  setErrorMsg(null);
                }}
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void handleSave()}
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Saving…' : 'Save & Mark Verified'}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-[13px]">
              <InfoRow icon={Mail} label="Email" value={candidate.email} />
              <InfoRow icon={Phone} label="Phone" value={candidate.phone} />
              <InfoRow icon={MapPin} label="Location" value={candidate.location} />
              <InfoRow
                icon={Briefcase}
                label="Experience"
                value={
                  candidate.years_experience !== null
                    ? `${candidate.years_experience} years${candidate.current_title ? ` · ${candidate.current_title}` : ''}`
                    : candidate.current_title
                }
              />
              <div className="sm:col-span-2">
                <InfoRow icon={GraduationCap} label="Education" value={candidate.education_summary} />
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-foreground-tertiary">
                Skills Found in Resume
              </p>
              {candidate.extracted_skills.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {candidate.extracted_skills.map((skill) => (
                    <Badge key={skill} variant="outline">
                      {skill}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-foreground-tertiary">No skills extracted yet.</p>
              )}
            </div>

            {Array.isArray(candidate.work_history) && candidate.work_history.length > 0 && (
              <div className="space-y-3 border-t border-border pt-4">
                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-foreground-tertiary">
                  Work History
                </p>
                <div className="space-y-3">
                  {candidate.work_history.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border bg-surface-subtle p-3.5 text-[13px]"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-foreground">
                          {item.role || 'Role not specified'}
                          {item.company ? ` · ${item.company}` : ''}
                        </p>
                        {item.dates && (
                          <span className="text-xs text-foreground-tertiary">{item.dates}</span>
                        )}
                      </div>
                      {item.highlights?.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-foreground-secondary">
                          {item.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-foreground-tertiary" strokeWidth={1.75} />
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-[0.03em] text-foreground-tertiary">
          {label}
        </p>
        <p className="truncate text-[13px] text-foreground">
          {value?.trim() ? value : <span className="text-foreground-tertiary">Not found</span>}
        </p>
      </div>
    </div>
  );
}

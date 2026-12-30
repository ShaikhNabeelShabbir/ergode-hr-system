import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, X, ArrowRight } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useJobs } from '@/hooks/useJobs';
import { useRunScreening, useUploadResume } from '@/hooks/useApplications';
import { validateResumePdfSignature } from '@/lib/validators';
import { cn, formatBytes } from '@/lib/utils';

type UploadStage = 'idle' | 'uploading' | 'analyzing' | 'done' | 'error';

interface ResumeUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultJobId?: string;
}

export function ResumeUploadDialog({
  open,
  onOpenChange,
  defaultJobId,
}: ResumeUploadDialogProps) {
  const navigate = useNavigate();
  const { data: jobs = [] } = useJobs();
  const uploadMutation = useUploadResume();
  const screenMutation = useRunScreening();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [jobId, setJobId] = React.useState(defaultJobId ?? '');
  const [file, setFile] = React.useState<File | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [stage, setStage] = React.useState<UploadStage>('idle');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [createdAppId, setCreatedAppId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setJobId(defaultJobId ?? jobs.find((j) => j.status === 'open')?.id ?? jobs[0]?.id ?? '');
      setFile(null);
      setStage('idle');
      setErrorMsg(null);
      setCreatedAppId(null);
    }
  }, [open, defaultJobId, jobs]);

  const handleFilePick = async (picked: File | null) => {
    setErrorMsg(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const validationError = await validateResumePdfSignature(picked);
    if (validationError) {
      setErrorMsg(validationError);
      setFile(null);
      toast.error(validationError);
      return;
    }
    setFile(picked);
  };

  // Region: Multi-stage upload -> backend Edge Function AI analysis flow
  // Keeps `createdAppId` on failure so HR can retry analysis without re-uploading.
  const handleStart = async () => {
    if (!jobId) {
      setErrorMsg('Please select a job opening first.');
      return;
    }
    if (!file) {
      setErrorMsg('Please select a PDF resume to upload.');
      return;
    }

    setErrorMsg(null);
    let appId = createdAppId;

    try {
      if (!appId) {
        setStage('uploading');
        const created = await uploadMutation.mutateAsync({ file, jobId });
        appId = created.applicationId;
        setCreatedAppId(appId);
      }

      setStage('analyzing');
      const result = await screenMutation.mutateAsync(appId);
      setStage('done');
      if (result.prompt_injection_flagged) {
        toast.warning(
          'Resume analyzed — suspicious instruction-like text was flagged for human review.',
        );
      } else {
        toast.success('Resume analyzed and ready for human review');
      }
    } catch (err) {
      setStage('error');
      const msg = err instanceof Error ? err.message : 'Unable to process this resume.';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const busy = stage === 'uploading' || stage === 'analyzing';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload PDF Resume</DialogTitle>
          <DialogDescription>
            Files are stored privately and analyzed via the backend Edge Function. Results are for human review only.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Job Selector */}
          <div className="space-y-1.5">
            <Label htmlFor="upload-job-select">Target Job Opening</Label>
            <Select value={jobId} onValueChange={setJobId} disabled={busy || stage === 'done'}>
              <SelectTrigger id="upload-job-select">
                <SelectValue placeholder="Choose a job opening…" />
              </SelectTrigger>
              <SelectContent>
                {jobs.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-foreground-secondary">
                    No jobs found. Create a job opening first.
                  </div>
                ) : (
                  jobs.map((j) => (
                    <SelectItem key={j.id} value={j.id}>
                      {j.title}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Dropzone */}
          {stage !== 'done' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (busy) return;
                handleFilePick(e.dataTransfer.files?.[0] ?? null).catch(() => undefined);
              }}
              onClick={() => {
                if (!busy) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-8 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                dragging
                  ? 'border-primary bg-primary-soft/60'
                  : 'border-border-strong bg-surface-subtle hover:border-primary/60',
                busy && 'pointer-events-none opacity-65',
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  handleFilePick(e.target.files?.[0] ?? null).catch(() => undefined);
                  e.target.value = '';
                }}
              />

              {file ? (
                <div className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary-soft text-primary">
                    <FileText className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-foreground">{file.name}</p>
                    <p className="text-xs text-foreground-tertiary tabular-nums">
                      {formatBytes(file.size)} · PDF
                    </p>
                  </div>
                  {!busy && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFile(null);
                        setCreatedAppId(null);
                        setStage('idle');
                      }}
                      className="rounded-full p-1 text-foreground-secondary hover:bg-accent hover:text-foreground"
                      aria-label="Remove selected file"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-card border border-border text-foreground-secondary shadow-card">
                    <Upload className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <p className="text-[13.5px] font-medium text-foreground">
                    Drop a PDF resume here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-foreground-tertiary">
                    Text-based PDF only · Max 10 MB · Synthetic data recommended
                  </p>
                </>
              )}
            </div>
          )}

          {/* Stage Progress */}
          {busy && (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-[13px]">
              <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {stage === 'uploading'
                    ? 'Uploading securely to private storage…'
                    : 'Extracting details & gathering resume evidence…'}
                </p>
                <p className="text-xs text-foreground-secondary">
                  {stage === 'analyzing'
                    ? 'Running server-side PDF extraction and OpenRouter analysis.'
                    : 'Computing SHA-256 fingerprint and creating record.'}
                </p>
              </div>
            </div>
          )}

          {stage === 'done' && (
            <div className="flex items-start gap-3 rounded-2xl border border-status-matched-border bg-status-matched-bg px-4 py-3.5 text-[13px] text-status-matched-fg">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="font-semibold">Ready for human review</p>
                <p className="mt-0.5 opacity-90">
                  Candidate details, skill alignment evidence, and summary have been extracted. Please verify against the original PDF.
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-status-missing-border bg-status-missing-bg px-3.5 py-3 text-[13px] text-status-missing-fg">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div>
                <p>{errorMsg}</p>
                {createdAppId && (
                  <p className="mt-1 text-xs opacity-85">
                    The PDF is already saved securely—you can retry analysis or open the candidate profile to enter details manually.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          {stage === 'done' && createdAppId ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  onOpenChange(false);
                  navigate(`/candidates/${createdAppId}`);
                }}
              >
                Review Candidate
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </>
          ) : (
            <>
              {createdAppId && stage === 'error' ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(`/candidates/${createdAppId}`);
                  }}
                >
                  Open Profile Manually
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
              )}
              <Button onClick={() => void handleStart()} disabled={busy || !file || !jobId}>
                {busy
                  ? stage === 'uploading'
                    ? 'Uploading…'
                    : 'Analyzing…'
                  : stage === 'error' && createdAppId
                    ? 'Retry Analysis'
                    : 'Upload & Analyze'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

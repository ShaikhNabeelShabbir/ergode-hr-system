import * as React from 'react';
import { FileText, ExternalLink, RotateCcw } from 'lucide-react';
import { createResumeSignedUrl } from '@/services/resumesService';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { formatBytes } from '@/lib/utils';

interface PdfPreviewPaneProps {
  storagePath: string;
  filename: string;
  sizeBytes: number;
}

// ---------------------------------------------------------------------------
// Private Resume PDF Preview Pane
// Requests a short-lived signed URL (10 min TTL) from the private Supabase
// Storage bucket so candidate files are never publicly accessible.
// ---------------------------------------------------------------------------
export function PdfPreviewPane({ storagePath, filename, sizeBytes }: PdfPreviewPaneProps) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const loadSignedUrl = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const signed = await createResumeSignedUrl(storagePath, 600);
      setUrl(signed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load PDF preview.');
    } finally {
      setLoading(false);
    }
  }, [storagePath]);

  React.useEffect(() => {
    void loadSignedUrl();
  }, [loadSignedUrl]);

  return (
    <div className="flex h-full min-h-[480px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card lg:min-h-[calc(100vh-120px)]">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-subtle px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-foreground">{filename}</p>
            <p className="text-[11px] text-foreground-tertiary tabular-nums">
              {formatBytes(sizeBytes)} · Private signed link
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => void loadSignedUrl()}
            title="Refresh preview link"
            aria-label="Refresh preview link"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
          {url && (
            <Button asChild variant="ghost" size="sm">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Open</span>
              </a>
            </Button>
          )}
        </div>
      </div>

      <div className="relative flex-1 bg-muted/40">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error ? (
          <div className="p-5">
            <ErrorBanner
              title="PDF preview unavailable"
              message={error}
              onRetry={() => void loadSignedUrl()}
            />
          </div>
        ) : url ? (
          <iframe
            src={`${url}#toolbar=1&view=FitH`}
            title={`Resume preview: ${filename}`}
            className="h-full min-h-[440px] w-full border-0 lg:min-h-[calc(100vh-176px)]"
          />
        ) : null}
      </div>
    </div>
  );
}

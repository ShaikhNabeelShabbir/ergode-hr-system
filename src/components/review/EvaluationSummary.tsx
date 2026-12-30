import { Sparkles, Quote } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { SummaryEvidenceItem } from '@/types/database';

interface EvaluationSummaryProps {
  summary: string | null;
  evidence: SummaryEvidenceItem[];
  model: string | null;
}

export function EvaluationSummary({ summary, evidence, model }: EvaluationSummaryProps) {
  if (!summary) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-foreground-secondary" strokeWidth={1.75} />
            Evaluation Summary
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-[13px] text-foreground-secondary">
            No evaluation summary is available yet. Run resume analysis to generate an evidence-backed overview.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Evaluation Summary
          </CardTitle>
          <Badge variant="info" className="text-[11px]">
            AI-Suggested · Verify with PDF
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-[13.5px] leading-6 text-foreground">{summary}</p>

        {evidence.length > 0 && (
          <div className="space-y-2.5 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-foreground-tertiary">
              Supporting Resume Evidence
            </p>
            <ul className="space-y-2.5">
              {evidence.map((item, idx) => (
                <li key={idx} className="space-y-1 text-[13px]">
                  <p className="text-foreground leading-5">{item.point}</p>
                  {item.quote && (
                    <blockquote className="flex items-start gap-2 border-l-2 border-primary/40 bg-surface-subtle px-3 py-1.5 text-xs italic text-foreground-secondary rounded-r-lg">
                      <Quote className="mt-0.5 h-3 w-3 shrink-0 opacity-60" />
                      <span>“{item.quote}”</span>
                    </blockquote>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {model && (
          <p className="text-[11px] text-foreground-tertiary pt-1 font-mono">
            Generated via {model}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

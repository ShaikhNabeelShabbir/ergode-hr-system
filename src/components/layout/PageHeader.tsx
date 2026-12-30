import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  backLink?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, backLink, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {backLink && <div className="mb-1.5">{backLink}</div>}
        <h1 className="text-xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-2xl">
          {title}
        </h1>
        {description && (
          <p className="text-[13px] leading-5 text-foreground-secondary sm:text-sm">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}

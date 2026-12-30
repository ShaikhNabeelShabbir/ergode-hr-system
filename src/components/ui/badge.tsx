import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-4 transition-colors duration-150 whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary-soft text-primary',
        secondary: 'border-border bg-secondary text-foreground-secondary',
        outline: 'border-border bg-card text-foreground-secondary',
        matched:
          'border-status-matched-border bg-status-matched-bg text-status-matched-fg',
        partial:
          'border-status-partial-border bg-status-partial-bg text-status-partial-fg',
        missing:
          'border-status-missing-border bg-status-missing-bg text-status-missing-fg',
        info: 'border-status-info-border bg-status-info-bg text-status-info-fg',
        interview:
          'border-status-interview-border bg-status-interview-bg text-status-interview-fg',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };

import { Toaster as Sonner } from 'sonner';
import { useTheme } from '@/hooks/useTheme';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            'group toast !rounded-2xl !border !border-border !bg-card !text-foreground !shadow-modal',
          description: '!text-foreground-secondary',
          actionButton: '!bg-primary !text-primary-foreground !rounded-[8px]',
          cancelButton: '!bg-secondary !text-secondary-foreground !rounded-[8px]',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

import { NavLink } from 'react-router-dom';
import { LayoutGrid, Briefcase, Users, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { cn, getInitials } from '@/lib/utils';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/useAuth';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/jobs', label: 'Jobs', icon: Briefcase, end: false },
  { to: '/candidates', label: 'Candidates', icon: Users, end: false },
];

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-primary shadow-sm">
        <svg width="18" height="18" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M6 10.5C6 9.4 6.9 8.5 8 8.5H24C25.1 8.5 26 9.4 26 10.5C26 11.6 25.1 12.5 24 12.5H8C6.9 12.5 6 11.6 6 10.5Z" fill="white" />
          <path d="M6 16.5C6 15.4 6.9 14.5 8 14.5H18.5C19.6 14.5 20.5 15.4 20.5 16.5C20.5 17.6 19.6 18.5 18.5 18.5H8C6.9 18.5 6 17.6 6 16.5Z" fill="white" fillOpacity="0.82" />
          <path d="M6 22.5C6 21.4 6.9 20.5 8 20.5H14C15.1 20.5 16 21.4 16 22.5C16 23.6 15.1 24.5 14 24.5H8C6.9 24.5 6 23.6 6 22.5Z" fill="white" fillOpacity="0.64" />
          <circle cx="22.5" cy="22" r="3" fill="white" />
        </svg>
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold tracking-[-0.015em] text-foreground">
          Ergode Talent
        </p>
        {!compact && (
          <p className="truncate text-[11px] text-foreground-tertiary">HR Workspace</p>
        )}
      </div>
    </div>
  );
}

export function SidebarNav({
  onNavigate,
  inDrawer = false,
}: {
  onNavigate?: () => void;
  inDrawer?: boolean;
}) {
  const { user, profile, signOut } = useAuth();
  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'HR Reviewer';
  const email = user?.email || '';

  return (
    <div className="flex h-full flex-col">
      <div className={cn('px-4 py-5', inDrawer && 'pr-12')}>
        <BrandMark />
      </div>

      <nav className="flex-1 space-y-1 px-3" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-foreground-secondary hover:bg-accent hover:text-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3 p-3">
        <div className="px-1">
          <ThemeToggle className="w-full justify-between [&>button]:flex-1" />
        </div>

        <Separator />

        <div className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground-secondary">
            {getInitials(displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-foreground">{displayName}</p>
            <p className="truncate text-[11px] text-foreground-tertiary">{email}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => toast.success('Signed out safely'));
            }}
            title="Sign out"
            aria-label="Sign out"
            className="shrink-0 rounded-[8px] p-1.5 text-foreground-secondary transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </div>
  );
}

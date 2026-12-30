import * as React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { loginSchema, sanitizeRedirectPath, signupSchema } from '@/lib/validators';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { BrandMark } from '@/components/layout/SidebarNav';

// ---------------------------------------------------------------------------
// Login & Registration Screen (Shared HR Workspace)
// Supports public self-signup & sign-in, sanitizes post-login redirect paths
// to defeat open-redirect attacks, and surfaces consistent toast feedback.
// ---------------------------------------------------------------------------
export function LoginPage() {
  const { session, configured, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = sanitizeRedirectPath(
    (location.state as { from?: { pathname?: string } })?.from?.pathname,
  );

  const [mode, setMode] = React.useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null);

  if (session) {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'signin') {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setErrorMsg(parsed.error.issues[0]?.message ?? 'Please enter valid credentials.');
        return;
      }
      setSubmitting(true);
      try {
        await signIn(parsed.data.email, parsed.data.password);
        toast.success('Signed in to Ergode Talent');
        navigate(from, { replace: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign in failed.';
        setErrorMsg(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = signupSchema.safeParse({ full_name: fullName, email, password });
      if (!parsed.success) {
        setErrorMsg(parsed.error.issues[0]?.message ?? 'Please check all fields.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await signUp(parsed.data.email, parsed.data.password, parsed.data.full_name);
        if (res.needsEmailConfirmation) {
          setInfoMsg(
            'Account created! Please check your email to confirm your address before signing in.',
          );
          toast.info('Account created — verify your email to continue.');
          setMode('signin');
        } else {
          toast.success('HR account created and signed in');
          navigate(from, { replace: true });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Account creation failed.';
        setErrorMsg(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="flex w-full justify-end p-4 sm:p-6">
        <ThemeToggle compact />
      </div>

      <div className="flex flex-1 items-center justify-center px-4 pb-12 pt-2">
        <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandMark />
          <p className="text-[13.5px] text-foreground-secondary max-w-xs">
            Human-reviewed recruitment workspace for organizing roles and verifying resume evidence.
          </p>
        </div>

        {!configured && (
          <div className="rounded-2xl border border-status-partial-border bg-status-partial-bg px-4 py-3 text-xs leading-5 text-status-partial-fg">
            <p className="font-semibold">Supabase environment variables missing</p>
            <p className="mt-0.5">
              Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> (or{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>) to your{' '}
              <code className="font-mono">.env</code> file and restart the dev server.
            </p>
          </div>
        )}

        <Card className="rounded-[20px] shadow-card-hover">
          <CardContent className="p-6 pt-6 sm:p-6 sm:pt-6 space-y-5">
            <Tabs
              value={mode}
              onValueChange={(v) => {
                setMode(v as 'signin' | 'signup');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">Sign In</TabsTrigger>
                <TabsTrigger value="signup">Create Account</TabsTrigger>
              </TabsList>
            </Tabs>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-status-missing-border bg-status-missing-bg px-3 py-2.5 text-xs text-status-missing-fg">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-status-matched-border bg-status-matched-bg px-3 py-2.5 text-xs text-status-matched-fg">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-name">Full Name</Label>
                  <Input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Alex Morgan"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-email">Work Email</Label>
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="hr@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">Password</Label>
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting || !configured}
              >
                {submitting
                  ? mode === 'signin'
                    ? 'Signing in…'
                    : 'Creating account…'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Create HR Account'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-foreground-tertiary">
          Shared HR workspace · Use synthetic demo data only
        </p>
        </div>
      </div>
    </div>
  );
}

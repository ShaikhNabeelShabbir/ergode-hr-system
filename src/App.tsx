import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { LoginPage } from '@/pages/LoginPage';
import {
  CandidateDetailSkeleton,
  JobDetailSkeleton,
  RoutePageSkeleton,
} from '@/components/shared/PageSkeletons';

// Lazy-loaded route chunks keep initial bundle fast and lightweight
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const JobsPage = lazy(() =>
  import('@/pages/JobsPage').then((m) => ({ default: m.JobsPage })),
);
const JobDetailPage = lazy(() =>
  import('@/pages/JobDetailPage').then((m) => ({ default: m.JobDetailPage })),
);
const CandidatesPage = lazy(() =>
  import('@/pages/CandidatesPage').then((m) => ({ default: m.CandidatesPage })),
);
const CandidateDetailPage = lazy(() =>
  import('@/pages/CandidateDetailPage').then((m) => ({ default: m.CandidateDetailPage })),
);
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/*"
          element={
            <AuthGuard>
              <AppShell>
                <Routes>
                  <Route
                    path="/"
                    element={
                      <Suspense fallback={<RoutePageSkeleton />}>
                        <DashboardPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/jobs"
                    element={
                      <Suspense fallback={<RoutePageSkeleton />}>
                        <JobsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/jobs/:id"
                    element={
                      <Suspense fallback={<JobDetailSkeleton />}>
                        <JobDetailPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/candidates"
                    element={
                      <Suspense fallback={<RoutePageSkeleton />}>
                        <CandidatesPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/candidates/:id"
                    element={
                      <Suspense fallback={<CandidateDetailSkeleton />}>
                        <CandidateDetailPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="*"
                    element={
                      <Suspense fallback={<RoutePageSkeleton />}>
                        <NotFoundPage />
                      </Suspense>
                    }
                  />
                </Routes>
              </AppShell>
            </AuthGuard>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

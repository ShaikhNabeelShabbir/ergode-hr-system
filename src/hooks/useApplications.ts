import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createApplicationFromPdf,
  deleteApplication,
  listApplications,
} from '@/services/applicationsService';
import { invokeScreenResume } from '@/services/aiService';
import { useAuth } from '@/hooks/useAuth';
import type { CandidateFiltersState } from '@/types/domain';

export const APPLICATIONS_KEY = ['applications'] as const;

export function useApplications(filters?: Partial<CandidateFiltersState>) {
  const { session } = useAuth();
  return useQuery({
    queryKey: [...APPLICATIONS_KEY, filters ?? {}],
    queryFn: () => listApplications(filters),
    enabled: Boolean(session),
  });
}

export function useUploadResume() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({ file, jobId }: { file: File; jobId: string }) => {
      if (!user) throw new Error('You must be signed in.');
      return createApplicationFromPdf(file, jobId, user.id);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      void qc.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

export function useRunScreening() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) => invokeScreenResume(applicationId),
    onSettled: (_data, _err, applicationId) => {
      void qc.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
    },
  });
}

export function useDeleteApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ applicationId, storagePath }: { applicationId: string; storagePath: string }) =>
      deleteApplication(applicationId, storagePath),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      void qc.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

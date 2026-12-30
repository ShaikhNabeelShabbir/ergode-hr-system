import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createJob, deleteJob, getJobById, listJobs, updateJob, updateJobStatus, updateJobWeights } from '@/services/jobsService';
import { useAuth } from '@/hooks/useAuth';
import type { JobFormInput } from '@/types/domain';
import type { JobStatus } from '@/types/database';

export const JOBS_KEY = ['jobs'] as const;

export function useJobs() {
  const { session } = useAuth();
  return useQuery({
    queryKey: JOBS_KEY,
    queryFn: listJobs,
    enabled: Boolean(session),
  });
}

export function useJob(jobId: string | undefined) {
  const { session } = useAuth();
  return useQuery({
    queryKey: [...JOBS_KEY, jobId],
    queryFn: () => getJobById(jobId!),
    enabled: Boolean(session && jobId),
  });
}

export function useCreateJob() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (input: JobFormInput) => {
      if (!user) throw new Error('You must be signed in.');
      return createJob(input, user.id);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
    },
  });
}

export function useUpdateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, input }: { jobId: string; input: JobFormInput }) =>
      updateJob(jobId, input),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
      void qc.invalidateQueries({ queryKey: [...JOBS_KEY, updated.id] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useUpdateJobStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, status }: { jobId: string; status: JobStatus }) =>
      updateJobStatus(jobId, status),
    onSuccess: (_res, { jobId }) => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
      void qc.invalidateQueries({ queryKey: [...JOBS_KEY, jobId] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useUpdateJobWeights() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      jobId,
      requiredWeight,
      preferredWeight,
    }: {
      jobId: string;
      requiredWeight: number;
      preferredWeight: number;
    }) => updateJobWeights(jobId, requiredWeight, preferredWeight),
    onSuccess: (_count, { jobId }) => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
      void qc.invalidateQueries({ queryKey: [...JOBS_KEY, jobId] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
      void qc.invalidateQueries({ queryKey: ['application'] });
    },
  });
}

export function useDeleteJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => deleteJob(jobId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getApplicationDetail,
  overrideSkillMatch,
  updateApplicationStatus,
  updateCandidateFields,
  updateHrNotes,
} from '@/services/applicationsService';
import { useAuth } from '@/hooks/useAuth';
import type { CandidateEditInput } from '@/types/domain';
import type { ApplicationStatus, SkillMatchStatus } from '@/types/database';

export function useCandidateDetail(applicationId: string | undefined) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['application', applicationId],
    queryFn: () => getApplicationDetail(applicationId!),
    enabled: Boolean(session && applicationId),
  });
}

export function useUpdateApplicationStatus(applicationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({
      status,
      previousStatus,
    }: {
      status: ApplicationStatus;
      previousStatus: ApplicationStatus;
    }) => {
      if (!user) throw new Error('You must be signed in.');
      return updateApplicationStatus(applicationId, status, previousStatus, user.id);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useUpdateHrNotes(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notes: string) => updateHrNotes(applicationId, notes),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
    },
  });
}

export function useUpdateCandidateFields(candidateId: string, applicationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (input: CandidateEditInput) => {
      if (!user) throw new Error('You must be signed in.');
      return updateCandidateFields(candidateId, applicationId, input, user.id);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useOverrideSkillMatch(applicationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (params: {
      skillMatchId: string;
      skillName: string;
      previousStatus: SkillMatchStatus;
      newStatus: SkillMatchStatus;
      hrNote: string;
      allMatchesForScore: {
        id: string;
        priority: 'required' | 'preferred';
        weight: number;
        status: SkillMatchStatus;
      }[];
      requiredWeightPct: number;
      preferredWeightPct: number;
    }) => {
      if (!user) throw new Error('You must be signed in.');
      return overrideSkillMatch({ ...params, applicationId, userId: user.id });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteInterviewQuestion,
  generateInterviewQuestions,
  listInterviewQuestions,
} from '@/services/interviewService';
import { useAuth } from '@/hooks/useAuth';

export function useInterviewQuestions(applicationId: string | undefined) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['interview-questions', applicationId],
    queryFn: () => listInterviewQuestions(applicationId!),
    enabled: Boolean(session && applicationId),
  });
}

export function useGenerateInterviewQuestions(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => generateInterviewQuestions(applicationId),
    onSuccess: (data) => {
      qc.setQueryData(['interview-questions', applicationId], data);
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
    },
  });
}

export function useDeleteInterviewQuestion(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => deleteInterviewQuestion(applicationId, questionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['interview-questions', applicationId] });
    },
  });
}

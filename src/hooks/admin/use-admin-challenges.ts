/** Desafios mensais de Hype Points: lista e criar, editar e excluir. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createChallenge, deleteChallenge, listChallenges, updateChallenge } from "@/shared/services/admin-challenges";
import type { Challenge, ChallengeBody } from "@/shared/hype-points.types";

export const challengeKeys = { list: ["admin", "hype-points", "challenges"] as const };

export function useChallenges() {
  return useQuery({ queryKey: challengeKeys.list, queryFn: listChallenges, staleTime: 15_000 });
}

export function useChallengeMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: challengeKeys.list });
  return {
    create: useMutation<Challenge, unknown, ChallengeBody>({ mutationFn: createChallenge, onSuccess: refresh }),
    update: useMutation<Challenge, unknown, { id: string; body: ChallengeBody }>({
      mutationFn: ({ id, body }) => updateChallenge(id, body),
      onSuccess: refresh,
    }),
    remove: useMutation<void, unknown, string>({ mutationFn: deleteChallenge, onSuccess: refresh }),
  };
}

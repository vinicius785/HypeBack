import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  acceptMyPlatformInvite,
  declineMyPlatformInvite,
  listMyPlatformInvites,
} from "@/shared/services/platform-invites";

export const MY_PLATFORM_INVITES_KEY = ["my-platform-invites"] as const;

/** Convites para a equipe da plataforma que a pessoa logada recebeu e ainda não respondeu. */
export function useMyPlatformInvites({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: MY_PLATFORM_INVITES_KEY,
    queryFn: listMyPlatformInvites,
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useAcceptPlatformInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acceptMyPlatformInvite(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MY_PLATFORM_INVITES_KEY }),
  });
}

export function useDeclinePlatformInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => declineMyPlatformInvite(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MY_PLATFORM_INVITES_KEY }),
  });
}

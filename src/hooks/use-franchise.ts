import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useWorkspaceQueryKey, withWorkspaceKey } from "@/hooks/use-workspace-query-key";
import { FRANCHISE_ENABLED } from "@/shared/constants/franchise";
import {
  addFranchiseMember,
  cancelFranchiseInvite,
  createFranchiseUnit,
  getFranchiseCampaignDetail,
  getFranchiseChatConversations,
  getFranchiseChatMessages,
  sendFranchiseChatMessage,
  getFranchiseInvites,
  removeFranchiseMember,
  getFranchiseCampaigns,
  getFranchiseFinancial,
  getFranchiseLink,
  removeFranchiseUnit,
  setFranchiseMockRole,
  type FranchiseMockRole,
  getFranchiseReport,
  getFranchiseTeam,
  getFranchiseUnits,
  type FranchiseAddMemberInput,
  type FranchiseCreateUnitInput,
} from "@/shared/services/franchise";

const NO_ACCESS = {
  isFranchisor: false,
  isUnit: false,
  franchisorName: undefined as string | undefined,
  unitName: undefined as string | undefined,
  since: undefined as string | undefined,
  loading: false,
} as const;

function useFranchiseLinkAccess() {
  const workspaceId = useWorkspaceQueryKey();
  const query = useQuery({
    queryKey: withWorkspaceKey(["franchise-link"], workspaceId),
    queryFn: getFranchiseLink,
    enabled: !!workspaceId,
  });
  const link = query.data;
  return {
    // A marca-mãe (vínculo ativo) ou uma marca que pode gerenciar franquias mas ainda não tem nenhuma unidade (vê a tela só para criar a primeira).
    isFranchisor: (link?.role === "franchisor" && link.status === "active") || link?.can_create_units === true,
    // A unidade aparece com o vínculo ativo; depois de sair da rede, nada. (Não há convite dentro da plataforma: a marca-mãe cadastra a
    // unidade e o proprietário recebe só um e-mail para entrar.)
    isUnit: link?.role === "unit" && link.status === "active",
    franchisorName: link?.franchisor_name,
    unitName: link?.unit_name,
    since: link?.since,
    loading: query.isLoading,
  };
}

/**
 * Quem pode ver a parte de Franquias: a marca-mãe com vínculo ativo (tela "Franquias") ou a unidade da rede (tela "Minha rede"), e
 * só com a flag ligada. Com a flag desligada nada é buscado nem aparece (nem se chama a consulta: a flag é uma constante, a ordem
 * dos hooks não muda): o resto da plataforma continua exatamente como hoje.
 */
export function useFranchiseAccess() {
  if (!FRANCHISE_ENABLED) return NO_ACCESS;
  // eslint-disable-next-line react-hooks/rules-of-hooks -- `FRANCHISE_ENABLED` é uma constante de módulo
  return useFranchiseLinkAccess();
}

/** Remover uma unidade da rede (só a marca-mãe): refaz a lista de unidades. */
export function useRemoveFranchiseUnit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (unitId: string) => removeFranchiseUnit(unitId),
    // Devolve a promessa: a mutação só termina depois de a lista de unidades ser refeita (assim quem criou ou removeu já vê a lista certa).
    onSuccess: () => client.invalidateQueries({ queryKey: ["franchise-units"] }),
  });
}

/** Só com dados simulados: troca o lado da rede em que a tela é vista (marca-mãe ou unidade). */
export function useFranchiseMockRole() {
  const client = useQueryClient();
  return (role: FranchiseMockRole) => {
    setFranchiseMockRole(role);
    void client.invalidateQueries({ queryKey: ["franchise-link"] });
    void client.invalidateQueries({ queryKey: ["franchise"] });
  };
}

export function useFranchiseUnits(enabled: boolean) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise-units"], workspaceId), queryFn: getFranchiseUnits, enabled: enabled && !!workspaceId });
}

export type FranchiseSection = "campaigns" | "financial" | "team" | "reports";

/** Os dados de UMA unidade e de UMA visão (só leitura). */
export function useFranchiseUnitCampaigns(unitId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise", "campaigns", unitId], workspaceId), queryFn: () => getFranchiseCampaigns(unitId!), enabled: !!unitId && !!workspaceId });
}
/** As informações de UMA campanha da unidade (só leitura). */
export function useFranchiseCampaignDetail(unitId: string | null, campaignId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({
    queryKey: withWorkspaceKey(["franchise", "campaign", unitId, campaignId], workspaceId),
    queryFn: () => getFranchiseCampaignDetail(unitId!, campaignId!),
    enabled: !!unitId && !!campaignId && !!workspaceId,
  });
}
export function useFranchiseUnitFinancial(unitId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise", "financial", unitId], workspaceId), queryFn: () => getFranchiseFinancial(unitId!), enabled: !!unitId && !!workspaceId });
}
export function useFranchiseUnitTeam(unitId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise", "team", unitId], workspaceId), queryFn: () => getFranchiseTeam(unitId!), enabled: !!unitId && !!workspaceId });
}
export function useFranchiseUnitReport(unitId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise", "reports", unitId], workspaceId), queryFn: () => getFranchiseReport(unitId!), enabled: !!unitId && !!workspaceId });
}

export function useFranchiseUnitInvites(unitId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({ queryKey: withWorkspaceKey(["franchise", "invites", unitId], workspaceId), queryFn: () => getFranchiseInvites(unitId!), enabled: !!unitId && !!workspaceId });
}

/** Adicionar, remover e cancelar convite na equipe da unidade: refaz a lista e os convites. */
export function useFranchiseTeamMutations(unitId: string) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["franchise", "team", unitId] });
    void client.invalidateQueries({ queryKey: ["franchise", "invites", unitId] });
  };
  return {
    add: useMutation({ mutationFn: (input: FranchiseAddMemberInput) => addFranchiseMember(unitId, input), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (userId: number) => removeFranchiseMember(unitId, userId), onSuccess: refresh }),
    cancelInvite: useMutation({ mutationFn: (inviteId: number) => cancelFranchiseInvite(unitId, inviteId), onSuccess: refresh }),
  };
}

/** Criar uma unidade da rede: refaz a lista de unidades. */
export function useCreateFranchiseUnit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: FranchiseCreateUnitInput) => createFranchiseUnit(input),
    // Devolve a promessa: a mutação só termina depois de a lista de unidades ser refeita (assim quem criou ou removeu já vê a lista certa).
    onSuccess: () => client.invalidateQueries({ queryKey: ["franchise-units"] }),
  });
}

/**
 * Chat entre a marca-mãe e as unidades. Sem socket nos dados simulados: a lista e a conversa abertas se atualizam sozinhas de tempos
 * em tempos (a API real traz o tempo real). `enabled` só liga com a gaveta aberta na aba da rede.
 */
export function useFranchiseChatConversations(enabled: boolean) {
  const workspaceId = useWorkspaceQueryKey();
  const client = useQueryClient();
  const { isFranchisor, franchisorName } = useFranchiseAccess();
  const side = isFranchisor ? "franchisor" : "unit";
  return useQuery({
    queryKey: withWorkspaceKey(["franchise", "chat", "conversations", side], workspaceId),
    // As unidades vêm do cache da lista de unidades (uma consulta só), não de uma nova a cada rodada.
    queryFn: async () => {
      const units = side === "franchisor" ? await client.ensureQueryData({ queryKey: withWorkspaceKey(["franchise-units"], workspaceId), queryFn: getFranchiseUnits }) : [];
      return getFranchiseChatConversations({ side, units, franchisorName });
    },
    enabled: enabled && !!workspaceId,
    refetchInterval: enabled ? 5000 : false,
  });
}

export function useFranchiseChatMessages(conversationId: string | null) {
  const workspaceId = useWorkspaceQueryKey();
  const { isFranchisor } = useFranchiseAccess();
  const side = isFranchisor ? "franchisor" : "unit";
  return useQuery({
    queryKey: withWorkspaceKey(["franchise", "chat", "messages", conversationId], workspaceId),
    queryFn: () => getFranchiseChatMessages(side, conversationId!),
    enabled: !!conversationId && !!workspaceId,
    refetchInterval: 4000,
  });
}

export function useSendFranchiseChatMessage(conversationId: string) {
  const client = useQueryClient();
  const { isFranchisor } = useFranchiseAccess();
  return useMutation({
    mutationFn: (body: string) => sendFranchiseChatMessage(isFranchisor ? "franchisor" : "unit", conversationId, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["franchise", "chat"] });
    },
  });
}

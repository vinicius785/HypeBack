/**
 * ADAPTADOR ÚNICO de franquias (visão da marca-mãe, SÓ LEITURA). Toda a tela de Franquias lê dados só por aqui.
 *
 * Hoje responde com dados simulados (`franchise.mock.ts`), porque a API ainda não tem as rotas
 * `/backoffice/franchise/...` (o contrato sai na PR 2 da API). Para trocar pela API: ponha `USE_MOCK = false` e preencha
 * cada função com a chamada real (os tipos abaixo são o que a tela espera; ajuste-os ao contrato). Não existe nenhuma
 * função de escrita: a marca-mãe só lê, e a API responde 403 a qualquer escrita dela sobre uma unidade.
 */
import type { CampaignManagementParticipant } from "./campaign-management";
import type { CampaignAudienceByAgeResponse, CampaignTopCityRow } from "./metrics";
import type { CampaignContent, CampaignContract, CampaignPhase, ContentMetrics, IdentifiedPost } from "@/shared/types";
import type { WorkspaceMember, WorkspaceRole } from "@/shared/types";
import { apiCreateFranchiseUnit, apiGetFranchiseCampaignDetail, apiGetFranchiseChatConversations, apiGetFranchiseChatMessages, apiGetFranchiseFinancial, apiSendFranchiseChatMessage, type FranchiseChatContext, type FranchiseChatSide, apiGetFranchiseLink, apiGetFranchiseTeam, apiListFranchiseCampaigns, apiListFranchiseUnits, apiRemoveFranchiseUnit } from "./franchise-api";
import type { PendingWorkspaceInvite } from "@/shared/services/workspace-invites";
import {
  mockAddMember,
  mockChatConversations,
  mockChatMessages,
  mockChatSend,
  mockCreateUnit,
  mockCancelInvite,
  mockCampaignDetail,
  mockCampaigns,
  mockFinancial,
  mockRemoveUnit,
  mockLink,
  mockMockRole,
  mockSetMockRole,
  mockInvites,
  mockRemoveMember,
  mockReport,
  mockTeam,
  mockUnits,
} from "./franchise.mock";

const USE_MOCK = true;

/**
 * Vínculo e unidades (PR 1 da API) já têm contrato: `franchise-api.ts`. Mantenha `false` até a API entrar no ar (migration 149, deploy e
 * `FRANCHISES_ENABLED` ligado no servidor); então ligue e troque `FRANCHISE_ENABLED`. O resto (campanhas, financeiro, equipe, chat…) segue simulado até as PRs 2 a 5.
 */
const USE_REAL_LINK_AND_UNITS = true;

/** PR 2 da API (no ar): a marca-mãe lê campanhas (lista) e financeiro de cada unidade. Equipe, detalhe, relatórios e chat seguem simulados. */
const USE_REAL_UNIT_READS = true;

/** PR 5 da API (no ar): o chat entre a marca-mãe e as unidades. */
const USE_REAL_CHAT = true;

/** O vínculo do workspace selecionado com uma franquia. `role` `null` = sem vínculo (nada muda na plataforma). */
export interface FranchiseLink {
  role: "franchisor" | "unit" | null;
  status: "pending" | "active" | "revoked";
  franchisor_name?: string;
  /** Só para a marca-mãe: quantas unidades a rede tem. */
  units_count?: number;
  /**
   * Uma marca (que não é agência nem unidade) cujo usuário pode gerenciar franquias: liga "Criar primeira unidade", mesmo sem nenhuma
   * unidade ainda.
   */
  can_create_units?: boolean;
  /**
   * Só para a unidade: o nome dela na rede e desde quando o vínculo está ativo (`YYYY-MM-DD`). Não há convite dentro da plataforma: quem
   * cadastra a unidade é a marca-mãe, e o proprietário dela recebe só um e-mail para definir a senha e entrar com acesso de Marca.
   */
  unit_name?: string;
  since?: string;
}

export interface FranchiseUnit {
  id: string;
  name: string;
  city: string;
  state: string;
  /** Desde quando a unidade está na rede (`YYYY-MM-DD`), quando a API informa. */
  since?: string;
}

/** Uma campanha da unidade, com o que o cartão da lista de Campanhas mostra (a mesma lista do workspace). */
export interface FranchiseCreateUnitInput {
  name: string;
  city: string;
  state: string;
  /** Quem vai ser o proprietário da unidade: recebe o e-mail com o código para definir a senha. */
  owner_email: string;
  /** Opcional: o nome do proprietário, só vale quando a conta dele ainda não existe. */
  owner_name?: string;
}

export interface FranchiseCampaign {
  id: string;
  title: string;
  description: string;
  /** Status normalizado. Rascunhos não existem para a marca-mãe: só campanhas ativas e finalizadas. */
  status: "active" | "finished";
  banner?: string;
  /** Só nos dados simulados: a lista real da API não traz alcance, publicações, pendências nem criadores (o cartão mostra "—"). */
  reach?: number;
  published?: number;
  pending?: number;
  creators?: number;
  /** ISO da última atualização (ordena "Mais recentes"). */
  updated_at: string;
}

/**
 * Uma campanha da unidade, só para visualizar, NA FORMA que as abas reais da campanha (Visão geral, Gerenciamento,
 * Contratos, Métricas e conteúdos) esperam: os mesmos tipos que a API de campanhas devolve a um workspace comum.
 */
export interface FranchiseCampaignDetail extends Omit<FranchiseCampaign, "reach" | "published" | "pending" | "creators"> {
  reach: number;
  published: number;
  pending: number;
  creators: number;
  /** `payment_method` da campanha (decide quais colunas do quadro aparecem). */
  payment_method: string;
  /** 0 a 100 (o `progress` do dashboard da campanha). */
  progress: number;
  /** Engajamento médio em % (o `engagement` do dashboard da campanha). */
  engagement_pct: number;
  phases: CampaignPhase[];
  /** O que `GET /campaigns/:id/management` devolve: os criadores em cada etapa do quadro. */
  participants: CampaignManagementParticipant[];
  /** O que `GET /campaigns/:id/contracts` devolve. */
  contracts: CampaignContract[];
  /** Conteúdos da campanha (o `contents` do dashboard). */
  contents: CampaignContent[];
  /** Métricas por conteúdo (o `by_content_id` de `GET /campaigns/:id/metrics/contents`). */
  contents_metrics: Record<string, ContentMetrics>;
  identified_posts: IdentifiedPost[];
  top_cities: CampaignTopCityRow[];
  audience_by_age: CampaignAudienceByAgeResponse | null;
}

/** Uma conversa do chat entre a marca-mãe e uma unidade. A marca-mãe tem uma conversa POR unidade; a unidade tem uma só, com a rede. */
export interface FranchiseChatConversation {
  /** Id da unidade (é uma conversa por unidade). */
  id: string;
  title: string;
  subtitle: string;
  unread: number;
  last_message: { body: string; created_at: string; mine: boolean } | null;
}

export interface FranchiseChatMessage {
  id: string;
  /** Quem escreveu: a marca-mãe ou a unidade. */
  from: "franchisor" | "unit";
  sender_name: string;
  body: string;
  created_at: string;
}

export interface FranchiseFinancialEntry {
  id: string;
  label: string;
  kind: "Entrada" | "Saída";
  /** Negativo nas saídas. */
  amount_cents: number;
  at: string;
}

/** O saldo é da própria unidade (cada unidade paga com o próprio saldo). */
export interface FranchiseFinancial {
  balance_cents: number;
  /** Total gasto em campanhas da unidade. */
  spent_cents: number;
  committed_cents: number;
  entries: FranchiseFinancialEntry[];
}

/** Um membro da equipe da unidade (o mesmo formato da equipe de um workspace comum). */
export type FranchiseMember = WorkspaceMember;

/** Convite enviado pela unidade que ainda não foi aceito. */
export type FranchisePendingInvite = PendingWorkspaceInvite;

export interface FranchiseAddMemberInput {
  email: string;
  /** Preenchido quando a pessoa ainda não tem conta (criar e vincular). */
  name?: string;
  role: Exclude<WorkspaceRole, "owner">;
}

export interface FranchiseReport {
  reach: number;
  views: number;
  engagement_pct: number;
  active_creators: number;
  finished_campaigns: number;
  months: Array<{ month: string; reach: number; campaigns: number }>;
}

const later = <T>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), 250));

function notWired(): never {
  throw new Error("As rotas de franquia da API ainda não foram ligadas.");
}

export const getFranchiseLink = async (): Promise<FranchiseLink> => (USE_REAL_LINK_AND_UNITS ? apiGetFranchiseLink() : USE_MOCK ? later(mockLink()) : notWired());

/**
 * ESCRITA da marca-mãe: remover uma unidade da rede (só ela cadastra e remove unidades; a unidade não sai por conta própria). A conta da
 * unidade continua existindo, com acesso de Marca; só deixa de fazer parte da rede. A API precisa de uma rota própria e liberada à marca-mãe.
 */
export const removeFranchiseUnit = async (unitId: string): Promise<void> => (USE_REAL_LINK_AND_UNITS ? apiRemoveFranchiseUnit(unitId) : USE_MOCK ? later(mockRemoveUnit(unitId)) : notWired());

/** Só com dados simulados: de que lado da rede a tela é vista (marca-mãe ou unidade). Some com a API real. */
export type FranchiseMockRole = "franchisor" | "unit";
// Com o vínculo e as unidades vindos da API não há "dados simulados" para mostrar nem troca de papel de teste: a barra some.
export const FRANCHISE_IS_MOCK = USE_MOCK && !USE_REAL_LINK_AND_UNITS;

/**
 * O que a API de franquias AINDA não tem (contrato: docs/franquias-api.md da API: vínculo, unidades, leitura da unidade e chat).
 * Enquanto for `false`, a tela esconde a parte (nada é inventado): relatórios da unidade e convidar/remover pessoas da equipe.
 */
export const FRANCHISE_HAS_REPORTS = false;
export const FRANCHISE_HAS_TEAM_WRITE = false;
export const getFranchiseMockRole = (): FranchiseMockRole => mockMockRole();
export const setFranchiseMockRole = (role: FranchiseMockRole): void => mockSetMockRole(role);
export const getFranchiseUnits = async (): Promise<FranchiseUnit[]> => (USE_REAL_LINK_AND_UNITS ? apiListFranchiseUnits() : USE_MOCK ? later(mockUnits()) : notWired());
export const getFranchiseCampaigns = async (unitId: string): Promise<FranchiseCampaign[]> => (USE_REAL_UNIT_READS ? apiListFranchiseCampaigns(unitId) : USE_MOCK ? later(mockCampaigns(unitId)) : notWired());
export const getFranchiseCampaignDetail = async (unitId: string, campaignId: string): Promise<FranchiseCampaignDetail | null> => (USE_REAL_UNIT_READS ? apiGetFranchiseCampaignDetail(unitId, campaignId) : USE_MOCK ? later(mockCampaignDetail(unitId, campaignId)) : notWired());
export const getFranchiseFinancial = async (unitId: string): Promise<FranchiseFinancial> => (USE_REAL_UNIT_READS ? apiGetFranchiseFinancial(unitId) : USE_MOCK ? later(mockFinancial(unitId)) : notWired());
/**
 * ESCRITA: criar uma unidade da rede (a marca-mãe cadastra a unidade e convida o proprietário dela). Como a equipe, é uma EXCEÇÃO à
 * regra "marca-mãe só lê": a API precisa de uma rota própria para isso e liberá-la para a marca-mãe (senão responde 403).
 */
export const createFranchiseUnit = async (input: FranchiseCreateUnitInput): Promise<FranchiseUnit> => (USE_REAL_LINK_AND_UNITS ? apiCreateFranchiseUnit(input) : USE_MOCK ? later(mockCreateUnit(input)) : notWired());
/**
 * CHAT entre a marca-mãe e as unidades (escrita dos dois lados). A marca-mãe conversa com cada unidade; a unidade só com a rede, nunca
 * com as irmãs. Com a API real vira o chat dela (socket ou consulta); aqui as mensagens ficam em memória.
 */
export const getFranchiseChatConversations = async (ctx: FranchiseChatContext): Promise<FranchiseChatConversation[]> => (USE_REAL_CHAT ? apiGetFranchiseChatConversations(ctx) : USE_MOCK ? later(mockChatConversations()) : notWired());
export const getFranchiseChatMessages = async (side: FranchiseChatSide, conversationId: string): Promise<FranchiseChatMessage[]> => (USE_REAL_CHAT ? apiGetFranchiseChatMessages(side, conversationId) : USE_MOCK ? later(mockChatMessages(conversationId)) : notWired());
export const sendFranchiseChatMessage = async (side: FranchiseChatSide, conversationId: string, body: string): Promise<FranchiseChatMessage> => (USE_REAL_CHAT ? apiSendFranchiseChatMessage(side, conversationId, body) : USE_MOCK ? later(mockChatSend(conversationId, body)) : notWired());
export type { FranchiseChatContext, FranchiseChatSide };
export const getFranchiseInvites = async (unitId: string): Promise<FranchisePendingInvite[]> => (USE_MOCK ? later(mockInvites(unitId)) : notWired());
/**
 * ESCRITAS na equipe da unidade (adicionar e remover pessoas). ATENÇÃO: a decisão da API era "a marca-mãe só lê (escrita = 403)";
 * a equipe é a exceção pedida pelo dono do produto. A API precisa liberar essas duas rotas para a marca-mãe, ou elas respondem 403.
 */
export const addFranchiseMember = async (unitId: string, input: FranchiseAddMemberInput): Promise<{ pending: boolean }> => (USE_MOCK ? later(mockAddMember(unitId, input)) : notWired());
export const removeFranchiseMember = async (unitId: string, userId: number): Promise<void> => (USE_MOCK ? later(mockRemoveMember(unitId, userId)) : notWired());
export const cancelFranchiseInvite = async (unitId: string, inviteId: number): Promise<void> => (USE_MOCK ? later(mockCancelInvite(unitId, inviteId)) : notWired());
export const getFranchiseTeam = async (unitId: string): Promise<FranchiseMember[]> => (USE_REAL_UNIT_READS ? apiGetFranchiseTeam(unitId) : USE_MOCK ? later(mockTeam(unitId)) : notWired());
export const getFranchiseReport = async (unitId: string): Promise<FranchiseReport> => (USE_MOCK ? later(mockReport(unitId)) : notWired());

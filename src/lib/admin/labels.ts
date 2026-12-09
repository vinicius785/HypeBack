/**
 * Rótulos pt-BR do vocabulário do contrato do Admin (`admin-platform.types.ts`).
 * Cada mapa é `Record<União, string>`: se o contrato ganhar um valor novo, o TypeScript acusa aqui.
 */
import type {
  AdminActivityKind,
  AdminAlertKind,
  AdminAlertSeverity,
  AdminCampaignStatus,
  AdminCreatorRegistrationState,
  AdminFigureKind,
  AdminMovementType,
  AdminUserKind,
  AdminUserAccountStatus,
  AdminWorkspaceActivity,
  AdminWorkspaceKind,
  AdminWorkspaceRole,
  AdminWorkspaceStatus,
} from "@/shared/admin-platform.types";
import type { AdminNotificationStatus } from "@/shared/types";

export const WORKSPACE_STATUS_LABEL: Record<AdminWorkspaceStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  archived: "Arquivado",
  deleted: "Excluído",
};

/** Atividade real derivada (não é o status do ciclo de vida: um workspace "Ativo" pode estar sem atividade). */
export const WORKSPACE_ACTIVITY_LABEL: Record<AdminWorkspaceActivity["state"], string> = {
  active: "Com atividade",
  inactive: "Sem atividade recente",
  never: "Nunca teve atividade",
};

export function workspaceActivityDescription(state: AdminWorkspaceActivity["state"], windowDays: number): string {
  if (state === "active") return `Teve atividade nos últimos ${windowDays} dias`;
  if (state === "inactive") return `Sem atividade há mais de ${windowDays} dias`;
  return "Nenhuma atividade registrada";
}

export const WORKSPACE_KIND_LABEL: Record<AdminWorkspaceKind, string> = {
  brand: "Marca",
  creator_personal: "Pessoal de criador",
  orphan: "Sem membros",
};

export const USER_STATUS_LABEL: Record<AdminUserAccountStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  deleted: "Excluído",
  // Criou a conta (ou foi importada/convidada) mas ainda não tem acesso ao app. A etapa em que parou vem pronta da API em
  // `pending_step.label` ("E-mail ainda não confirmado", "Convite recebido: a pessoa ainda não criou a senha"…).
  pending: "Em cadastro",
};

export const USER_KIND_LABEL: Record<AdminUserKind, string> = {
  creator: "Criador",
  brand: "Marca",
  agency: "Agência",
  admin: "Administrador da plataforma",
};

export const WORKSPACE_ROLE_LABEL: Record<AdminWorkspaceRole, string> = {
  owner: "Proprietário",
  admin: "Administrador do workspace",
  member: "Membro",
  aprovador: "Aprovador",
  observador: "Observador",
  juridico: "Jurídico",
  financeiro: "Financeiro",
  analista: "Analista",
  cliente: "Cliente",
  custom: "Personalizado",
};

export const CAMPAIGN_STATUS_LABEL: Record<AdminCampaignStatus, string> = {
  draft: "Rascunho",
  published: "Publicada",
  finished: "Finalizada",
};

export const CREATOR_REGISTRATION_LABEL: Record<AdminCreatorRegistrationState, string> = {
  complete: "Completo",
  incomplete: "Incompleto",
  stub: "Convite não aceito",
};

export const ALERT_SEVERITY_LABEL: Record<AdminAlertSeverity, string> = {
  critical: "Crítico",
  warning: "Atenção",
  info: "Informativo",
};

/** alert = fato objetivo armazenado; suggestion = heurística com limite escolhido pelo produto. */
export const ALERT_KIND_LABEL: Record<AdminAlertKind, string> = {
  alert: "Alerta",
  suggestion: "Sugestão",
};

/** Status de um comunicado (notificação) do Admin. */
export const NOTIFICATION_STATUS_LABEL: Record<AdminNotificationStatus, string> = {
  draft: "Rascunho",
  scheduled: "Agendada",
  sending: "Enviando",
  sent: "Enviada",
  partially_failed: "Entrega parcial",
  failed: "Falhou",
  cancelled: "Cancelada",
};

/**
 * Cor da etiqueta do comunicado (os mesmos nomes de tom do `AdminBadge`): em espera (agendada, enviando, parcial)
 * âmbar, enviada verde, falha vermelha, o resto cinza.
 */
export const NOTIFICATION_STATUS_TONE: Record<AdminNotificationStatus, "ok" | "warn" | "bad" | "muted"> = {
  draft: "muted",
  scheduled: "warn",
  sending: "warn",
  sent: "ok",
  partially_failed: "warn",
  failed: "bad",
  cancelled: "muted",
};

export const ACTIVITY_KIND_LABEL: Record<AdminActivityKind, string> = {
  admin_action: "Ação administrativa",
  workspace_created: "Workspace criado",
  campaign_created: "Campanha criada",
  charge_paid: "Aporte pago",
  member_joined: "Membro adicionado",
  withdrawal_paid: "Saque pago",
};

export const MOVEMENT_TYPE_LABEL: Record<AdminMovementType, string> = {
  charge: "Aporte",
  ledger_entry: "Lançamento",
  withdrawal: "Saque",
  transfer: "Transferência PIX",
};

// ---------------------------------------------------------------------------
// Números com definição (AdminFigure)
// ---------------------------------------------------------------------------

/** O rótulo que acompanha todo número: a tela nunca apresenta estimativa como realizado. */
export const FIGURE_KIND_LABEL: Record<AdminFigureKind, string> = {
  realized: "Realizado",
  committed: "Comprometido",
  stock: "Posição atual",
  derived: "Calculado",
  proxy: "Aproximado",
  unavailable: "Não apurado",
};

/** Uma frase sobre o que o tipo significa (vai no popover da definição, depois da regra do número). */
export const FIGURE_KIND_HELP: Record<AdminFigureKind, string> = {
  realized: "Fato consolidado: aporte com pagamento confirmado, PIX concluído ou liberação feita.",
  committed: "Compromisso futuro, ainda não é pagamento: reserva de saldo para criador.",
  stock: "Posição de agora, uma fotografia: não depende do período escolhido.",
  derived: "Calculado a partir de outros números por uma regra documentada.",
  proxy: "Aproximação declarada: serve de indicativo, não é o valor exato.",
  unavailable: "Este número não existe no banco de dados, por isso não é mostrado como zero.",
};

/** Etiqueta da conta que a plataforma usa para publicar na comunidade, e a explicação do balão. */
export const PERSONA_BADGE = "Personagem";
export const PERSONA_BADGE_TITLE = "Conta da plataforma para publicar na comunidade. Fica fora das contagens de criadores.";

/** O balão da etiqueta de administrador — o mesmo texto na lista e na ficha. */
export const PLATFORM_ADMIN_BADGE_TITLE = "Tem acesso ao Admin da plataforma";

/**
 * Quando o servidor responde 404 a uma rota que a tela conhece, ele não tem essa rota ainda — a
 * API subiu sem ela. É o único erro em que "Tente novamente" seria mentira, porque tentar de novo
 * não muda nada até a API ser atualizada. Por isso foge da forma dos outros erros, de propósito.
 */
export const ROUTE_MISSING = "O servidor ainda não tem esta função. Ela funciona depois que a API for atualizada.";

/**
 * A API recusa campo que ainda não conhece (`forbidNonWhitelisted`), e recusa a REQUISIÇÃO INTEIRA:
 * mandar `color` antes de ela subir não cria a etiqueta em cinza — não cria nada. A mensagem tem de
 * dizer isso, senão o administrador fecha o diálogo achando que deu certo. O formulário fica aberto
 * com o que ele digitou, então o caminho de saída é escolher "Sem cor" e salvar de novo.
 */
export const COLOR_MISSING =
  'Nada foi salvo: o servidor ainda não aceita cor nas etiquetas. Escolha "Sem cor" e tente de novo.';

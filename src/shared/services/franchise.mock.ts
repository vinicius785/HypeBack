/**
 * DADOS SIMULADOS de franquias. Só o adaptador (`franchise.ts`) importa este arquivo; nada mais na plataforma.
 * Sai inteiro quando a API entregar as rotas `/backoffice/franchise/...`.
 */
import type {
  FranchiseCampaign,
  FranchiseCampaignDetail,
  FranchiseChatConversation,
  FranchiseChatMessage,
  FranchiseCreateUnitInput,
  FranchiseFinancial,
  FranchiseLink,
  FranchiseAddMemberInput,
  FranchiseMember,
  FranchisePendingInvite,
  FranchiseReport,
  FranchiseUnit,
} from "./franchise";

const UNITS: FranchiseUnit[] = [
  { id: "mock-unit-1", name: "Unidade Pinheiros", city: "São Paulo", state: "SP" },
  { id: "mock-unit-2", name: "Unidade Savassi", city: "Belo Horizonte", state: "MG" },
  { id: "mock-unit-3", name: "Unidade Moinhos", city: "Porto Alegre", state: "RS" },
  { id: "mock-unit-4", name: "Unidade Boa Viagem", city: "Recife", state: "PE" },
];

/** Um número estável por unidade, para os dados não mudarem a cada abertura. */
function seed(unitId: string): number {
  return Number(unitId.replace(/\D/g, "")) || 1;
}

type MockRole = "franchisor" | "unit";
let mockRole: MockRole = "franchisor";
export const mockMockRole = (): MockRole => mockRole;
export function mockSetMockRole(role: MockRole): void {
  mockRole = role;
}
/** A marca-mãe remove a unidade da rede (some ao recarregar a página). */
export function mockRemoveUnit(unitId: string): void {
  const i = UNITS.findIndex((u) => u.id === unitId);
  if (i >= 0) UNITS.splice(i, 1);
  teams.delete(unitId);
  invites.delete(unitId);
}

export function mockLink(): FranchiseLink {
  if (mockRole === "franchisor") return { role: "franchisor", status: "active", franchisor_name: "Rede Sabor & Cia" };
  return {
    role: "unit",
    status: "active",
    franchisor_name: "Rede Sabor & Cia",
    unit_name: "Unidade Pinheiros",
    since: "2026-08-12",
  };
}
export const mockUnits = (): FranchiseUnit[] => [...UNITS];

/** Cria a unidade (some ao recarregar a página) e convida o proprietário por e-mail. */
export function mockCreateUnit(input: FranchiseCreateUnitInput): FranchiseUnit {
  const name = input.name.trim();
  if (UNITS.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
    throw Object.assign(new Error("Já existe uma unidade com este nome."), { status: 409 });
  }
  const unit: FranchiseUnit = { id: `mock-unit-${UNITS.length + 1}`, name, city: input.city.trim(), state: input.state };
  UNITS.push(unit);
  teams.set(unit.id, []);
  const now = new Date();
  invites.set(unit.id, [
    {
      id: nextId++,
      email: input.owner_email.trim(),
      role: "admin",
      roleLabel: "Proprietário",
      invitedByName: "Você",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
    },
  ]);
  return unit;
}

/** Unidades criadas na tela (as 4 de exemplo vêm prontas): começam sem campanha, sem saldo e sem relatório. */
const isNewUnit = (unitId: string) => !["mock-unit-1", "mock-unit-2", "mock-unit-3", "mock-unit-4"].includes(unitId);

export function mockCampaigns(unitId: string): FranchiseCampaign[] {
  if (isNewUnit(unitId)) return [];
  const n = seed(unitId);
  const base: Array<Omit<FranchiseCampaign, "id">> = [
    { title: "Lançamento do cardápio de verão", description: "Criadores locais provam o novo cardápio.", status: "active", reach: 184_000 + n * 21_000, published: 9 + n, pending: 3 + n, creators: 6 + n, updated_at: "2026-11-27T14:10:00Z" },
    { title: "Combo de fim de semana", description: "Divulgação do combo de sexta a domingo.", status: "active", reach: 96_000 + n * 12_000, published: 5 + n, pending: 1, creators: 3 + n, updated_at: "2026-11-25T18:30:00Z" },
    { title: "Inauguração da unidade", description: "Reveja a abertura com a vizinhança.", status: "finished", reach: 312_000 + n * 18_000, published: 12, pending: 0, creators: 5 + n, updated_at: "2026-10-31T21:00:00Z" },
    { title: "Dia das crianças", description: "Ação especial para famílias.", status: "finished", reach: 141_000, published: 8, pending: 0, creators: 5, updated_at: "2026-10-12T19:45:00Z" },
  ];
  return base.map((c, i) => ({ ...c, id: `${unitId}-c${i + 1}` }));
}

type Participant = FranchiseCampaignDetail["participants"][number];

/**
 * Caminho de status (os valores da API, como `GET /management` devolve) até cada etapa do quadro; o histórico do criador
 * segue esta ordem, um passo a cada dois dias. Atenção: na API `pending_approval` é a aprovação do ROTEIRO e
 * `awaiting_content_approval` a do CONTEÚDO (ver `management-status-map.ts`).
 */
const PATH = ["applications", "curation", "contract_pending", "approved", "pending_approval", "awaiting_content", "awaiting_content_approval", "content_approved", "awaiting_payment", "published"];
const PATH_OF: Record<string, string[]> = {
  invited: ["invited"],
  price_countered: ["applications", "curation", "price_proposed", "price_countered"],
  rejected: ["applications", "rejected"],
};
const pathTo = (status: string) => PATH_OF[status] ?? PATH.slice(0, PATH.indexOf(status) + 1);
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

const CREATORS: Array<[name: string, handle: string, network: "instagram" | "tiktok", followers: number, niche: string]> = [
  ["Marina Alves", "marinacome", "instagram", 84_000, "Gastronomia"],
  ["Pedro Vaz", "pedrovaz.food", "tiktok", 152_000, "Gastronomia"],
  ["Luiza Prado", "luizaprado", "instagram", 46_500, "Estilo de vida"],
  ["Caio Borges", "caiobfood", "tiktok", 61_200, "Gastronomia"],
  ["Ana Beatriz", "anabeatriz.sp", "instagram", 29_800, "Estilo de vida"],
  ["Rodrigo Leal", "rodrigoleal", "instagram", 112_000, "Gastronomia"],
  ["Tati Moraes", "tatimoraes", "tiktok", 73_400, "Humor"],
  ["Felipe Rocha", "felipe.rocha", "instagram", 18_900, "Família"],
  ["Júlia Nunes", "julianunes", "instagram", 38_100, "Estilo de vida"],
  ["Bruno Sá", "brunosa.eats", "tiktok", 22_700, "Gastronomia"],
  ["Carla Dias", "carladias", "instagram", 15_300, "Família"],
];
/** Etapa de cada criador numa campanha ativa: uma pessoa em cada parte do quadro. */
const ACTIVE_STATUS = ["published", "awaiting_payment", "awaiting_content_approval", "awaiting_content", "pending_approval", "contract_pending", "price_countered", "invited", "curation", "applications", "rejected"];
/** Numa campanha finalizada: todos publicados, menos um recusado na seleção. */
const FINISHED_STATUS = ["published", "published", "published", "published", "published", "published", "rejected"];

function participantsOf(campaignId: string, finished: boolean, end: number): Participant[] {
  const statuses = finished ? FINISHED_STATUS : ACTIVE_STATUS;
  return statuses.map((status, i) => {
    const [name, handle, network, followers, niche] = CREATORS[i];
    const id = `${campaignId}-cu${i + 1}`;
    const path = pathTo(status);
    // Quem aguarda conteúdo está parado há 6 dias (aparece "em atraso"); os demais andaram nos últimos dias.
    const last = end - (status === "awaiting_content" ? 6 : i % 3) * DAY;
    return {
      id,
      user_id: `${campaignId}-u${i + 1}`,
      name,
      username: handle,
      avatar: "",
      followers,
      engagement: 2.4 + (i % 5) * 0.6,
      nicheName: niche,
      social_network: network,
      social_networks: [{ id: `${id}-sn`, type: network, name, username: handle, members: followers }],
      status,
      price_negotiation:
        status === "price_countered"
          ? { proposed_price_cents: 90_000, counter_price_cents: 120_000, agreed_price_cents: null, price_status: "countered", origin: "brand" }
          : null,
      status_history: path.map((st, k) => ({
        id: `${id}-h${k + 1}`,
        status: st,
        previous_status: k > 0 ? path[k - 1] : null,
        source: st === "applications" || st === "price_countered" ? "app" : "backoffice",
        timestamp: iso(last - (path.length - 1 - k) * 2 * DAY),
        notes: st === "rejected" ? "Perfil fora da região da unidade." : undefined,
      })),
    };
  });
}

const AFTER_CONTRACT = PATH.slice(PATH.indexOf("contract_pending"));

export function mockCampaignDetail(unitId: string, campaignId: string): FranchiseCampaignDetail | null {
  const campaign = mockCampaigns(unitId).find((c) => c.id === campaignId);
  if (!campaign) return null;
  const finished = campaign.status === "finished";
  // Datas fixas (os dados não mudam a cada abertura): a última movimentação de uma campanha ativa é a do dia 27/11.
  const end = Date.parse(finished ? "2026-10-28T15:00:00Z" : "2026-11-27T15:00:00Z");
  const participants = participantsOf(campaignId, finished, end);

  const phases: FranchiseCampaignDetail["phases"] = [
    { id: `${campaignId}-p1`, objective: "Roteiros e prova do cardápio na unidade", postDate: finished ? "2026-10-10" : "2026-12-02", contentSubmissionDeadline: finished ? "2026-10-03" : "2026-11-28", formats: [{ id: `${campaignId}-f1`, socialNetwork: "instagram", contentType: "reels", quantity: "1" }], files: "" },
    { id: `${campaignId}-p2`, objective: "Publicação e resultados", postDate: finished ? "2026-10-31" : "2026-12-20", contentSubmissionDeadline: finished ? "2026-10-24" : "2026-12-12", formats: [{ id: `${campaignId}-f2`, socialNetwork: "tiktok", contentType: "video", quantity: "1" }], files: "" },
  ];

  const contracts: FranchiseCampaignDetail["contracts"] = participants
    .filter((p) => AFTER_CONTRACT.includes(p.status ?? ""))
    .map((p): FranchiseCampaignDetail["contracts"][number] => {
      const signed = p.status !== "contract_pending";
      const sentAt = p.status_history.find((h) => h.status === "contract_pending")?.timestamp ?? null;
      return {
        id: `${p.id}-ctr`,
        campaign_user_id: p.id,
        contract_type: "platform",
        status: signed ? "signed" : "sent",
        automation_provider: "docusign",
        automation_operation_id: null,
        representative_email: "gestao@exemplo.com.br",
        witness_1_email: null,
        witness_2_email: null,
        sent_at: sentAt,
        viewed_at: sentAt,
        signed_at: signed ? sentAt : null,
        rejected_at: null,
        expiration_at: sentAt ? iso(Date.parse(sentAt) + 15 * DAY) : null,
        created_at: sentAt,
        rejection_reason: null,
        signed_file_url: null,
        kanban_status: p.status ?? null,
        influencer_id: p.user_id ?? null,
        influencer_name: p.name,
        influencer_photo: null,
      };
    });

  const TITLES = ["Reels no salão", "Prova do cardápio", "Stories do dia", "Vídeo de bastidores", "Combo em família", "Fim de tarde na unidade"];
  const contentStatus: Record<string, FranchiseCampaignDetail["contents"][number]["status"]> = {
    awaiting_content_approval: "awaiting_approval",
    content_approved: "approved",
    awaiting_payment: "published",
    published: "published",
  };
  const contents: FranchiseCampaignDetail["contents"] = participants
    .filter((p) => contentStatus[p.status ?? ""])
    .map((p, i): FranchiseCampaignDetail["contents"][number] => {
      const network = p.social_network ?? "instagram";
      const at = p.status_history[p.status_history.length - 1]?.timestamp ?? iso(end);
      const status = contentStatus[p.status ?? ""];
      return {
        id: `${p.id}-ct`,
        influencerId: p.user_id ?? p.id,
        influencerName: p.name,
        influencerAvatar: "",
        socialNetwork: network,
        contentType: network === "tiktok" ? "Vídeo TikTok" : i % 2 ? "Stories" : "Reels",
        previewUrl: "",
        postUrl: status === "published" ? `https://www.${network}.com/p/${p.username}-${i + 1}` : "",
        status,
        phase_id: phases[i % phases.length].id,
        submittedAt: at,
        publishedAt: status === "published" ? at : undefined,
        caption: `${TITLES[i % TITLES.length]} com a ${campaign.title.toLowerCase()}.`,
      };
    });

  const contents_metrics: FranchiseCampaignDetail["contents_metrics"] = Object.fromEntries(
    contents
      .filter((c) => c.status === "published")
      .map((c, i) => [
        c.id,
        { contentId: c.id, views: 18_000 + i * 9_500, likes: 1_200 + i * 640, comments: 96 + i * 31, shares: 40 + i * 18, engagement: 3.1 + i * 0.4, reach: 14_000 + i * 7_800 },
      ]),
  );

  return {
    ...campaign,
    reach: campaign.reach ?? 0,
    published: campaign.published ?? 0,
    pending: campaign.pending ?? 0,
    creators: campaign.creators ?? 0,
    payment_method: "fixed",
    progress: finished ? 100 : Math.round((participants.filter((p) => p.status === "published").length / participants.length) * 100 + 40),
    engagement_pct: 3.4 + (seed(unitId) % 4) * 0.7,
    phases,
    participants,
    contracts,
    contents,
    contents_metrics,
    identified_posts: [],
    top_cities: [
      { rank: 1, city_name: UNITS.find((u) => u.id === unitId)?.city ?? "São Paulo", state: UNITS.find((u) => u.id === unitId)?.state ?? "SP", engagement_score: 920 },
      { rank: 2, city_name: "Campinas", state: "SP", engagement_score: 410 },
      { rank: 3, city_name: "Rio de Janeiro", state: "RJ", engagement_score: 260 },
    ],
    audience_by_age: {
      networks: {
        instagram: { has_data: true, age_buckets: [{ label: "18-24", percent: 31 }, { label: "25-34", percent: 42 }, { label: "35-44", percent: 19 }, { label: "45+", percent: 8 }] },
      },
    },
  };
}

export function mockFinancial(unitId: string): FranchiseFinancial {
  if (isNewUnit(unitId)) return { balance_cents: 0, spent_cents: 0, committed_cents: 0, entries: [] };
  const n = seed(unitId);
  return {
    balance_cents: 1_250_000 - n * 130_000,
    spent_cents: 640_000 + n * 55_000,
    committed_cents: 380_000 + n * 20_000,
    entries: [
      { id: `${unitId}-f1`, label: "Aporte por Pix", kind: "Entrada", amount_cents: 1_000_000, at: "2026-11-24" },
      { id: `${unitId}-f2`, label: "Pagamento de criadores: cardápio de verão", kind: "Saída", amount_cents: -420_000 - n * 15_000, at: "2026-11-20" },
      { id: `${unitId}-f3`, label: "Pagamento de criadores: combo de fim de semana", kind: "Saída", amount_cents: -180_000, at: "2026-11-12" },
      { id: `${unitId}-f4`, label: "Aporte por Pix", kind: "Entrada", amount_cents: 500_000, at: "2026-11-03" },
    ],
  };
}

/** A equipe de cada unidade vive aqui enquanto a API não existe: adicionar e remover mexem neste estado (some ao recarregar a página). */
const teams = new Map<string, FranchiseMember[]>();
const invites = new Map<string, FranchisePendingInvite[]>();
let nextId = 9000;

function seedTeam(unitId: string): FranchiseMember[] {
  const n = seed(unitId);
  const people: Array<[string, FranchiseMember["role"]]> = [
    [["Camila Duarte", "Rafael Lima", "Bianca Souza", "Thiago Alves"][n % 4], "owner"],
    [["Paula Ramos", "Diego Nunes", "Larissa Melo", "Marcos Pires"][n % 4], "admin"],
    [["Julia Costa", "Bruno Reis", "Fernanda Cruz", "Caio Matos"][n % 4], "member"],
  ];
  return people.map(([name, role], i) => ({
    user_id: n * 100 + i + 1,
    name,
    email: `${name.split(" ")[0].toLowerCase()}${n}@exemplo.com.br`,
    role,
    created_at: "2026-08-12T12:00:00Z",
  }));
}

export function mockTeam(unitId: string): FranchiseMember[] {
  if (!teams.has(unitId)) teams.set(unitId, seedTeam(unitId));
  return [...teams.get(unitId)!];
}

export function mockInvites(unitId: string): FranchisePendingInvite[] {
  return [...(invites.get(unitId) ?? [])];
}

const ROLE_TEXT: Record<string, string> = { admin: "Administrador", member: "Membro", aprovador: "Aprovador", observador: "Observador", juridico: "Jurídico", financeiro: "Financeiro", analista: "Analista", cliente: "Cliente" };

/** Com nome (pessoa nova) entra na hora; só com e-mail vira convite aguardando resposta. */
export function mockAddMember(unitId: string, input: FranchiseAddMemberInput): { pending: boolean } {
  const team = mockTeam(unitId);
  const list = (invites.get(unitId) ?? []).slice();
  if (team.some((m) => m.email.toLowerCase() === input.email.toLowerCase()) || list.some((i) => i.email.toLowerCase() === input.email.toLowerCase())) {
    throw Object.assign(new Error("Esta pessoa já faz parte da equipe ou já foi convidada."), { status: 409 });
  }
  if (input.name) {
    teams.set(unitId, [...team, { user_id: nextId++, name: input.name, email: input.email, role: input.role, created_at: new Date().toISOString() }]);
    return { pending: false };
  }
  const now = new Date();
  list.push({
    id: nextId++,
    email: input.email,
    role: input.role,
    roleLabel: ROLE_TEXT[input.role] ?? input.role,
    invitedByName: "Você",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
  });
  invites.set(unitId, list);
  return { pending: true };
}

export function mockRemoveMember(unitId: string, userId: number): void {
  teams.set(unitId, mockTeam(unitId).filter((m) => m.user_id !== userId || m.role === "owner"));
}

export function mockCancelInvite(unitId: string, inviteId: number): void {
  invites.set(unitId, mockInvites(unitId).filter((i) => i.id !== inviteId));
}

export function mockReport(unitId: string): FranchiseReport {
  if (isNewUnit(unitId)) return { reach: 0, views: 0, engagement_pct: 0, active_creators: 0, finished_campaigns: 0, months: [] };
  const n = seed(unitId);
  return {
    reach: 420_000 + n * 61_000,
    views: 780_000 + n * 92_000,
    engagement_pct: 4.2 + n * 0.3,
    active_creators: 8 + n * 2,
    finished_campaigns: 6 + n,
    months: [
      { month: "Jun/2026", reach: 52_000 + n * 4_000, campaigns: 1 },
      { month: "Jul/2026", reach: 61_000 + n * 5_000, campaigns: 2 },
      { month: "Ago/2026", reach: 74_000 + n * 6_000, campaigns: 2 },
      { month: "Set/2026", reach: 88_000 + n * 7_000, campaigns: 3 },
      { month: "Out/2026", reach: 96_000 + n * 9_000, campaigns: 3 },
      { month: "Nov/2026", reach: 49_000 + n * 10_000, campaigns: 2 },
    ],
  };
}

// ───────────── chat entre a marca-mãe e as unidades (em memória; some ao recarregar) ─────────────
const chats = new Map<string, FranchiseChatMessage[]>();
const readUpTo = new Map<string, number>();
const FRANCHISOR_NAME = "Rede Sabor & Cia";
const OWNER_OF = (unitId: string) => ["Camila Duarte", "Rafael Lima", "Bianca Souza", "Thiago Alves"][(Number(unitId.replace(/\D/g, "")) || 1) % 4];

function chatOf(unitId: string): FranchiseChatMessage[] {
  if (!chats.has(unitId)) {
    const owner = OWNER_OF(unitId);
    const t = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    chats.set(unitId, [
      { id: `${unitId}-m1`, from: "franchisor", sender_name: FRANCHISOR_NAME, body: "Oi! Já deu uma olhada nas campanhas de dezembro?", created_at: t(180) },
      { id: `${unitId}-m2`, from: "unit", sender_name: owner, body: "Oi! Já sim, estou fechando os criadores da semana.", created_at: t(170) },
      { id: `${unitId}-m3`, from: "unit", sender_name: owner, body: "Posso usar o mesmo roteiro do lançamento?", created_at: t(165) },
    ]);
    // A unidade 1 deixa uma mensagem sem ler para a marca-mãe, como exemplo de "não lida".
    readUpTo.set(`franchisor:${unitId}`, unitId === "mock-unit-1" ? 2 : 3);
    readUpTo.set(`unit:${unitId}`, 3);
  }
  return chats.get(unitId)!;
}

/** A unidade que a tela da unidade representa (a mesma da tela "Minha rede"). */
const UNIT_SIDE_ID = "mock-unit-1";

export function mockChatConversations(): FranchiseChatConversation[] {
  const side = mockRole === "franchisor" ? "franchisor" : "unit";
  const units = side === "franchisor" ? UNITS : UNITS.filter((u) => u.id === UNIT_SIDE_ID);
  return units.map((u) => {
    const list = chatOf(u.id);
    const last = list[list.length - 1];
    const read = readUpTo.get(`${side}:${u.id}`) ?? list.length;
    return {
      id: u.id,
      title: side === "franchisor" ? u.name : FRANCHISOR_NAME,
      subtitle: side === "franchisor" ? `${u.city}/${u.state}` : "Marca-mãe",
      unread: list.slice(read).filter((m) => m.from !== side).length,
      last_message: last ? { body: last.body, created_at: last.created_at, mine: last.from === side } : null,
    };
  });
}

export function mockChatMessages(conversationId: string): FranchiseChatMessage[] {
  const side = mockRole === "franchisor" ? "franchisor" : "unit";
  const list = chatOf(conversationId);
  readUpTo.set(`${side}:${conversationId}`, list.length);
  return [...list];
}

/** Envia como o lado de quem está vendo; e, só nos dados simulados, o outro lado responde sozinho um instante depois. */
export function mockChatSend(conversationId: string, body: string): FranchiseChatMessage {
  const side = mockRole === "franchisor" ? "franchisor" : "unit";
  const list = chatOf(conversationId);
  const message: FranchiseChatMessage = {
    id: `${conversationId}-m${nextId++}`,
    from: side,
    sender_name: side === "franchisor" ? FRANCHISOR_NAME : OWNER_OF(conversationId),
    body: body.trim(),
    created_at: new Date().toISOString(),
  };
  list.push(message);
  readUpTo.set(`${side}:${conversationId}`, list.length);
  setTimeout(() => {
    const other = side === "franchisor" ? "unit" : "franchisor";
    chatOf(conversationId).push({
      id: `${conversationId}-m${nextId++}`,
      from: other,
      sender_name: other === "franchisor" ? FRANCHISOR_NAME : OWNER_OF(conversationId),
      body: "Recebido! Já te retorno.",
      created_at: new Date().toISOString(),
    });
  }, 4000);
  return message;
}

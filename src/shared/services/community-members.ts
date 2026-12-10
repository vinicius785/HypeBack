/**
 * Equipe da comunidade — escopo **global (super-admin)**, como `community-posts.ts`: sem header `Workspace-Id`,
 * protegido por `PlatformAdminGuard`. Moderador e selo roxo são só identificação visual, nunca dão acesso ao Admin.
 */
import { shieldFetch } from "@/lib/admin/shield";
import { getApiUrl, getAuthToken } from "@/lib/utils/api";

const BASE = "/admin/community/members";

/**
 * Etiqueta de personagem: uma palavra curta que o Vinicius cadastra uma vez e escolhe no cadastro
 * do personagem. Aparece como um chip ao lado do nome na Comunidade, igual ao "Moderador".
 *
 * O `id` é o uuid PÚBLICO, não o serial do banco — mesma forma do grupo. Guardar o serial aqui
 * vazaria id interno na tela.
 *
 * Só personagem recebe etiqueta: a API trava isso no banco, e a tela não oferece em pessoa real.
 */
export interface CommunityLabel {
  id: string;
  name: string;
  /** Um dos seis nomes de `label-colors.ts`, ou nulo: nulo é o chip cinza de sempre. */
  color?: string | null;
  /**
   * Quantos personagens usam esta etiqueta, para avisar antes de excluir. Conta só personagem NÃO
   * excluído — os excluídos não mostram chip em lugar nenhum, então contá-los faria o aviso mentir
   * para cima. E pode estar velho no instante do clique, se alguém criar um personagem com ela
   * nesse meio-tempo: por isso o texto nunca promete exatidão.
   *
   * Ausente numa API que ainda não subiu com etiquetas.
   */
  personas_count?: number;
}

export interface CommunityMember {
  id: string;
  name: string;
  username: string | null;
  email: string;
  avatar_url: string | null;
  is_moderator: boolean;
  /** Selo roxo de conta oficial. */
  is_verified: boolean;
  verified_at: string | null;
  /**
   * Conta criada no Backoffice para a plataforma publicar (um "personagem"), não a conta de uma
   * pessoa. Vem `false` nas contas comuns, e pode vir ausente numa API mais velha.
   *
   * Personagem é SEMPRE verificado, então `is_verified` não serve para separá-lo: é este campo.
   */
  is_persona?: boolean;
  /**
   * A etiqueta escolhida, ou `null` quando não tem. Ausente numa API que ainda não subiu com
   * etiquetas — por isso opcional, e não porque o campo seja incerto.
   */
  label?: CommunityLabel | null;
}

export interface CommunityMembersMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface CommunityMembersPage {
  items: CommunityMember[];
  meta: CommunityMembersMeta;
}

/** `team` = quem já é moderador ou conta oficial; `all` = qualquer pessoa (para buscar e promover). */
export type CommunityMembersFilter = "team" | "moderators" | "verified" | "all";

export interface ListCommunityMembersParams {
  filter?: CommunityMembersFilter;
  q?: string;
  page?: number;
  perPage?: number;
}

export interface UpdateCommunityMemberInput {
  moderator?: boolean;
  verified?: boolean;
}

function headers(json = false): Record<string, string> {
  return {
    Accept: "application/json",
    "Client-Type": "backoffice",
    Authorization: `Bearer ${getAuthToken() ?? ""}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
    // NÃO incluir "Workspace-Id" — escopo global (PlatformAdminGuard).
  };
}

async function failWith(res: Response, fallback: string): Promise<never> {
  let message = fallback;
  let code: string | undefined;
  try {
    const body = await res.json();
    const raw = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
    if (typeof raw === "string" && raw) message = raw;
    // O `code` do contrato (`username_taken`, `persona_always_verified`) para quem traduz.
    if (typeof body?.code === "string") code = body.code;
  } catch {
    /* corpo não-JSON — mantém o texto padrão */
  }
  throw Object.assign(new Error(message), { status: res.status, code });
}

export async function listCommunityMembers(params: ListCommunityMembersParams = {}): Promise<CommunityMembersPage> {
  const qs = new URLSearchParams();
  if (params.filter) qs.set("filter", params.filter);
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.page) qs.set("page", String(params.page));
  if (params.perPage) qs.set("per_page", String(params.perPage));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(getApiUrl(`${BASE}${suffix}`), { headers: headers() });
  if (!res.ok) return failWith(res, "Não foi possível carregar as pessoas.");
  const body = await res.json();
  return { items: body.data as CommunityMember[], meta: body.meta as CommunityMembersMeta };
}

/**
 * Personagem novo. `username` é minúsculo e só aceita letras, números, ponto, traço e sublinhado —
 * a tela já corta o resto, e o servidor recusa o repetido com `username_taken` (inclusive quando
 * duas criações correm juntas).
 *
 * Não existe campo de selo no corpo: o servidor grava sempre verificado.
 */
export interface CreatePersonaInput {
  name: string;
  username: string;
  photoUrl?: string | null;
  description?: string | null;
  /** A etiqueta escolhida. `null` ou ausente = sem etiqueta. */
  labelId?: string | null;
}

export const PERSONA_NAME_MAX = 100;
export const PERSONA_USERNAME_MAX = 50;
/** O que o servidor aceita no @: minúsculas, números, ponto, traço e sublinhado. */
export const PERSONA_USERNAME_RE = /^[a-z0-9._-]+$/;

export async function createPersona(input: CreatePersonaInput): Promise<CommunityMember> {
  const res = await shieldFetch(getApiUrl("/admin/community/personas"), {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify({
      name: input.name,
      username: input.username,
      ...(input.photoUrl ? { photoUrl: input.photoUrl } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.labelId ? { labelId: input.labelId } : {}),
    }),
  });
  if (!res.ok) return failWith(res, "Não foi possível criar o personagem.");
  const body = await res.json();
  return body.data as CommunityMember;
}

/**
 * O que a edição pode mandar. **Campo ausente quer dizer "não mexe"** — é assim que o servidor lê,
 * comparando com `undefined`.
 *
 * `null` só tem sentido em `labelId`, para tirar o chip. Em nome, @, foto e descrição o servidor
 * recusa `null` com 400, por decisão do dono: foto e descrição se **trocam**, não se apagam. Por
 * isso aqui não existe `| null` nelas — o tipo diz a mesma coisa que a rota.
 */
export interface UpdatePersonaInput {
  name?: string;
  username?: string;
  photoUrl?: string;
  description?: string;
  /** A etiqueta escolhida; `null` tira o chip. Ausente não mexe. */
  labelId?: string | null;
}

/**
 * Edita um personagem. Diferente das outras telas do Admin, que mandam o corpo inteiro no update,
 * aqui vai **só o que mudou**: um corpo completo levaria `null` nos campos vazios, e a rota recusa
 * `null` em quatro dos cinco campos. Quem monta o corpo é a tela, que sabe o que a pessoa tocou.
 *
 * Corpo vazio é recusado com `empty_update`, então a tela não deixa salvar sem mudança nenhuma.
 */
export async function updatePersona(personaId: string, input: UpdatePersonaInput): Promise<CommunityMember> {
  const res = await shieldFetch(getApiUrl(`/admin/community/personas/${encodeURIComponent(personaId)}`), {
    method: "PATCH",
    headers: headers(true),
    body: JSON.stringify(input),
  });
  if (!res.ok) return failWith(res, "Não foi possível salvar o personagem.");
  const body = await res.json();
  return body.data as CommunityMember;
}

export async function updateCommunityMember(userId: string, input: UpdateCommunityMemberInput): Promise<CommunityMember> {
  const res = await shieldFetch(getApiUrl(`${BASE}/${encodeURIComponent(userId)}`), {
    method: "PATCH",
    headers: headers(true),
    body: JSON.stringify(input),
  });
  if (!res.ok) return failWith(res, "Não foi possível salvar a alteração.");
  const body = await res.json();
  return body.data as CommunityMember;
}

const LABELS = "/admin/community/labels";

/**
 * As etiquetas cadastradas, para escolher no cadastro do personagem. A lista é pequena por
 * natureza (é um punhado de palavras), então vem inteira, sem paginar.
 */
export async function listCommunityLabels(): Promise<CommunityLabel[]> {
  const res = await shieldFetch(getApiUrl(LABELS), { headers: headers() });
  if (!res.ok) return failWith(res, "Não foi possível carregar as etiquetas.");
  const body = await res.json();
  return (body.data ?? []) as CommunityLabel[];
}

export const LABEL_NAME_MAX = 40;

/**
 * Cria uma etiqueta. Dois nomes iguais são barrados pela API (comparando sem espaços nas pontas e
 * sem diferenciar maiúscula de minúscula), que devolve `label_name_taken` — dois chips com o mesmo
 * texto no feed ninguém distingue olhando.
 */
export async function createCommunityLabel(name: string, color?: string | null): Promise<CommunityLabel> {
  const res = await shieldFetch(getApiUrl(LABELS), {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify({ name, ...(color ? { color } : {}) }),
  });
  if (!res.ok) return failWith(res, "Não foi possível criar a etiqueta.");
  const body = await res.json();
  return body.data as CommunityLabel;
}

/** Renomear. Vale a mesma regra de nome repetido da criação. */
/**
 * Um PATCH para o que mudou. Nome e cor juntos de propósito: quem renomeia e recolore na mesma
 * edição não deve gerar duas chamadas, que podem falhar pela metade e deixar a etiqueta com o
 * nome novo e a cor velha.
 *
 * `color: null` tira a cor e volta ao chip cinza — por isso o campo é testado por presença da
 * chave, não por valor verdadeiro.
 */
export async function updateCommunityLabel(
  id: string,
  // `name` é obrigatório na API, mesmo quando só a cor muda: mandar só a cor dá 400. Quem chama já
  // tem o nome carregado na listagem, então o custo é zero — e o tipo evita a descoberta por erro.
  patch: { name: string; color?: string | null },
): Promise<CommunityLabel> {
  const res = await shieldFetch(getApiUrl(`${LABELS}/${encodeURIComponent(id)}`), {
    method: "PATCH",
    headers: headers(true),
    body: JSON.stringify(patch),
  });
  if (!res.ok) return failWith(res, "Não foi possível salvar a etiqueta.");
  const body = await res.json();
  return body.data as CommunityLabel;
}

/**
 * Excluir. Do lado da API é um `deleted_at`, e o vínculo com os personagens continua — quem tinha
 * a etiqueta simplesmente deixa de mostrar o chip. Isso é rede de segurança do servidor, não
 * função da tela: aqui não existe lista de excluídas nem botão de restaurar, e por isso a palavra
 * é "Excluir" e não "Arquivar", que prometeria uma volta que a tela não dá.
 */
export async function deleteCommunityLabel(id: string): Promise<void> {
  const res = await shieldFetch(getApiUrl(`${LABELS}/${encodeURIComponent(id)}`), {
    method: "DELETE",
    headers: headers(),
  });
  if (!res.ok) await failWith(res, "Não foi possível excluir a etiqueta.");
}


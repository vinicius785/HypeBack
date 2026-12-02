import { getApiUrl, getAuthToken } from "@/lib/utils/api";
import { buildApiError } from "@/lib/workspace-state/api-error";

/** Convite para a equipe da plataforma, do ponto de vista de quem foi convidado (`GET /me/platform-invites`). */
export interface MyPlatformInvite {
  /** UUID do convite. */
  id: string;
  role: string;
  roleLabel: string;
  roleDescription: string | null;
  invitedByName: string | null;
  expiresAt: string;
  /** `false` = o e-mail da conta ainda não foi confirmado: a pessoa precisa confirmar antes de aceitar. */
  canAccept: boolean;
}

const headers = () => ({
  "Content-Type": "application/json",
  Accept: "application/json",
  "Client-Type": "backoffice",
  Authorization: `Bearer ${getAuthToken()}`,
});

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

async function failure(request: Response, fallback: string): Promise<never> {
  const body = await request.json().catch(() => ({}));
  throw buildApiError(request.status, body, fallback);
}

/** Convites pendentes da pessoa logada. API sem a rota (404) vira "nenhum convite": o app não quebra antes do deploy. */
export async function listMyPlatformInvites(): Promise<MyPlatformInvite[]> {
  const request = await fetch(getApiUrl("/me/platform-invites"), { headers: headers() });
  if (request.status === 404) return [];
  if (!request.ok) return failure(request, "Falha ao carregar os convites da equipe");
  const body = (await request.json().catch(() => ({}))) as { data?: unknown };
  const rows = Array.isArray(body.data) ? body.data : [];
  return rows
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && (r as { id?: unknown }).id != null)
    .map((r) => ({
      id: String(r.id),
      role: String(r.role ?? ""),
      roleLabel: text(r.role_label) ?? "Equipe",
      roleDescription: text(r.role_description),
      invitedByName: text(r.invited_by_name),
      expiresAt: String(r.expires_at ?? ""),
      canAccept: r.can_accept !== false,
    }));
}

export async function acceptMyPlatformInvite(id: string): Promise<void> {
  const request = await fetch(getApiUrl(`/me/platform-invites/${id}/accept`), { method: "POST", headers: headers() });
  if (!request.ok) await failure(request, "Não foi possível aceitar o convite.");
}

export async function declineMyPlatformInvite(id: string): Promise<void> {
  const request = await fetch(getApiUrl(`/me/platform-invites/${id}/decline`), { method: "POST", headers: headers() });
  if (!request.ok) await failure(request, "Não foi possível recusar o convite.");
}

/** Texto do erro do aceite (códigos do contrato), em português claro. */
export function describePlatformInviteError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case "EMAIL_NOT_VERIFIED":
      return "Confirme o e-mail da sua conta antes de aceitar o convite.";
    case "PLATFORM_INVITE_EXPIRED":
      return "Este convite venceu. Peça um novo a quem convidou.";
    case "PLATFORM_INVITE_NOT_PENDING":
      return "Este convite já foi respondido ou cancelado.";
    case "PLATFORM_INVITE_NOT_FOUND":
      return "Não encontramos este convite.";
    default:
      return error instanceof Error && error.message ? error.message : "Não foi possível concluir. Tente de novo.";
  }
}

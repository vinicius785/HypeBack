import { getApiUrl, getAuthToken } from "@/lib/utils/api";
import type { User } from "../types";

function mapUserFromApi(raw: unknown): User {
  if (!raw || typeof raw !== "object") {
    throw new Error("Resposta de usuário inválida");
  }
  const o = raw as Record<string, unknown>;
  const id = Number(o.id);
  if (!Number.isFinite(id)) {
    throw new Error("Resposta de usuário inválida");
  }
  const av = o.avatar ?? o.photo ?? o.profile_photo;
  const platformRole =
    typeof o.platform_role === "string" ? o.platform_role : undefined;
  const isPlatformAdmin =
    o.is_platform_admin === true ||
    platformRole === "admin" ||
    (Array.isArray(o.abilities) &&
      (o.abilities as unknown[]).includes("platform:admin"));
  return {
    id,
    name: String(o.name ?? ""),
    email: String(o.email ?? ""),
    phone: o.phone != null && String(o.phone).trim() ? String(o.phone) : null,
    email_verified_at:
      o.email_verified_at != null ? String(o.email_verified_at) : undefined,
    created_at: String(o.created_at ?? ""),
    updated_at: String(o.updated_at ?? ""),
    avatar: typeof av === "string" && av.trim() ? av : null,
    pending_email:
      typeof o.pending_email === "string" && o.pending_email.trim() ? o.pending_email : null,
    birth_date: typeof o.birth_date === "string" && o.birth_date ? o.birth_date.slice(0, 10) : null,
    is_platform_admin: isPlatformAdmin || undefined,
    platform_role: isPlatformAdmin
      ? "admin"
      : platformRole === "support" || platformRole === "viewer"
        ? platformRole
        : undefined,
  };
}

export interface UpdateProfileData {
  name?: string;
  email?: string;
  /** Só dígitos (10 ou 11). A API grava sem confirmar; a confirmação por código é `updatePhone` + `verifyPhone`. */
  phone?: string;
  /** `YYYY-MM-DD`. */
  birth_date?: string;
}

interface UpdatePhoneData {
  phone: string;
}

interface VerifyPhoneData {
  phone: string;
  code: string;
}

export async function getCurrentUser(): Promise<User> {
  const request = await fetch(getApiUrl("/me"), {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Client-Type": "backoffice",
      Authorization: `Bearer ${getAuthToken()}`,
    },
  });

  if (!request.ok) {
    // Se for erro 429 (Too Many Requests), não tentar novamente
    if (request.status === 429) {
      const error = new Error("Muitas requisições. Aguarde um momento.") as any;
      error.status = 429;
      error.response = { status: 429 };
      throw error;
    }

    let errorData;
    try {
      errorData = await request.json();
    } catch {
      errorData = { message: "Failed to get current user" };
    }

    // Criar erro com status code para tratamento adequado
    const error = new Error(errorData?.message || "Failed to get current user") as any;
    error.status = request.status;
    error.response = { status: request.status };
    throw error;
  }

  const response = await request.json();

  return mapUserFromApi(response.data);
}

/**
 * Atualiza dados básicos do usuário autenticado.
 * Tenta `PUT /me`; se a API usar outro verbo/path, ajuste aqui.
 */
export async function updateCurrentUserProfile(
  data: UpdateProfileData,
): Promise<User> {
  const request = await fetch(getApiUrl("/me"), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Client-Type": "backoffice",
      Authorization: `Bearer ${getAuthToken()}`,
    },
    body: JSON.stringify(data),
  });

  if (!request.ok) {
    let errorData: { message?: string; code?: unknown; error?: unknown; errors?: Record<string, string[]> };
    try {
      errorData = await request.json();
    } catch {
      errorData = { message: "Não foi possível atualizar o perfil" };
    }
    const msg =
      EMAIL_CHANGE_ERRORS[String(errorData?.code ?? errorData?.error ?? "")] ??
      (typeof errorData?.message === "string"
        ? errorData.message
        : "Não foi possível atualizar o perfil");
    throw new Error(msg);
  }

  const response = await request.json();
  return mapUserFromApi(response.data);
}

/** Códigos de erro da troca de e-mail (`PUT /me` e `POST /me/email/confirm`). */
export const EMAIL_CHANGE_ERRORS: Record<string, string> = {
  EMAIL_CHANGE_CODE_INVALID: "Código incorreto ou vencido. Confira o e-mail ou peça um novo código.",
  EMAIL_ALREADY_REGISTERED: "Esse e-mail já pertence a outra conta.",
  EMAIL_CHANGE_THROTTLED: "Aguarde um minuto para pedir outro código.",
  EMAIL_DELIVERY_UNAVAILABLE: "Não conseguimos enviar o e-mail agora. Tente de novo em instantes.",
};

/** POST /me/email/confirm — troca o e-mail com o código enviado ao e-mail novo. */
export async function confirmEmailChange(code: string): Promise<{ email: string; message?: string }> {
  const request = await fetch(getApiUrl("/me/email/confirm"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Client-Type": "backoffice",
      Authorization: `Bearer ${getAuthToken()}`,
    },
    body: JSON.stringify({ code }),
  });
  if (!request.ok) {
    let body: { code?: unknown; error?: unknown; message?: unknown } = {};
    try {
      body = await request.json();
    } catch {
      // corpo vazio ou não-JSON
    }
    const errCode = String(body.code ?? body.error ?? "");
    const err = new Error(
      EMAIL_CHANGE_ERRORS[errCode] ??
        (typeof body.message === "string" && body.message ? body.message : "Não foi possível confirmar o e-mail."),
    ) as Error & { code?: string };
    err.code = errCode;
    throw err;
  }
  const data = (await request.json()).data ?? {};
  return { email: String(data.email ?? ""), message: typeof data.message === "string" ? data.message : undefined };
}

async function readApiMessage(request: Response, fallback: string): Promise<string> {
  try {
    const body = await request.json();
    if (typeof body?.message === "string" && body.message.trim()) return body.message;
    if (Array.isArray(body?.message) && typeof body.message[0] === "string") return body.message[0];
  } catch {
    // corpo vazio ou não-JSON
  }
  if (request.status === 413) return "A imagem é grande demais. O tamanho máximo é 5 MB.";
  return fallback;
}

/** POST /me/photo — multipart, campo `photo`. Devolve o usuário com o novo `avatar`. */
export async function uploadProfilePhoto(photo: Blob | File, filename = photo instanceof File ? photo.name : "foto.jpg"): Promise<User> {
  const body = new FormData();
  body.append("photo", photo, filename);
  const request = await fetch(getApiUrl("/me/photo"), {
    method: "POST",
    headers: { Accept: "application/json", "Client-Type": "backoffice", Authorization: `Bearer ${getAuthToken()}` },
    body,
  });
  if (!request.ok) throw new Error(await readApiMessage(request, "Não foi possível enviar a foto. Tente novamente."));
  return mapUserFromApi((await request.json()).data);
}

/** DELETE /me/photo — volta ao avatar com iniciais. */
export async function removeProfilePhoto(): Promise<User> {
  const request = await fetch(getApiUrl("/me/photo"), {
    method: "DELETE",
    headers: { Accept: "application/json", "Client-Type": "backoffice", Authorization: `Bearer ${getAuthToken()}` },
  });
  if (!request.ok) throw new Error(await readApiMessage(request, "Não foi possível remover a foto. Tente novamente."));
  return mapUserFromApi((await request.json()).data);
}

export async function updatePhone(data: UpdatePhoneData): Promise<void> {
  const request = await fetch(getApiUrl("/me/phone"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Client-Type": "backoffice",
      Authorization: `Bearer ${getAuthToken()}`,
    },
    body: JSON.stringify(data),
  });

  if (!request.ok) {
    let errorData;
    try {
      errorData = await request.json();
    } catch {
      errorData = { message: "Failed to update phone" };
    }
    throw errorData || "Failed to update phone";
    }
}

export async function verifyPhone(data: VerifyPhoneData): Promise<void> {
  const request = await fetch(getApiUrl("/me/phone/verify"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Client-Type": "backoffice",
      Authorization: `Bearer ${getAuthToken()}`,
    },
    body: JSON.stringify(data),
  });

  if (!request.ok) {
    let errorData;
    try {
      errorData = await request.json();
    } catch {
      errorData = { message: "Failed to verify phone" };
    }
    throw errorData || "Failed to verify phone";
    }
}

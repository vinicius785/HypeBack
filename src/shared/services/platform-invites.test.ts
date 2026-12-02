import { afterEach, describe, expect, it, vi } from "vitest";

import { describePlatformInviteError, listMyPlatformInvites } from "./platform-invites";

afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body }));

describe("convites da equipe da plataforma (quem recebe)", () => {
  it("traduz o contrato da API para o que o cartão usa", async () => {
    respond(200, {
      data: [{ id: "0ff3909c-uuid", role: "support", role_label: "Suporte", role_description: "Atende pedidos", invited_by_name: "Vini", expires_at: "2026-12-05T00:00:00Z", can_accept: false }],
    });
    expect(await listMyPlatformInvites()).toEqual([
      { id: "0ff3909c-uuid", role: "support", roleLabel: "Suporte", roleDescription: "Atende pedidos", invitedByName: "Vini", expiresAt: "2026-12-05T00:00:00Z", canAccept: false },
    ]);
  });

  it("API sem a rota (404) vira nenhum convite", async () => {
    respond(404, {});
    expect(await listMyPlatformInvites()).toEqual([]);
  });

  it("explica os erros do aceite em português", () => {
    expect(describePlatformInviteError({ code: "EMAIL_NOT_VERIFIED" })).toMatch(/Confirme o e-mail/);
    expect(describePlatformInviteError({ code: "PLATFORM_INVITE_EXPIRED" })).toMatch(/venceu/);
    expect(describePlatformInviteError({ code: "PLATFORM_INVITE_NOT_PENDING" })).toMatch(/já foi respondido/);
  });
});

/** Convite da equipe (sem conta): e-mail da URL travado, código + nome + senha, entra logado. Em `src/test` porque `src/screens` é lido pelo gerador de rotas. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({
  navigate: vi.fn(),
  search: { email: "caio@hypeapp.com.br" },
  firstAccess: vi.fn(),
  saveAuthToken: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  useNavigate: () => ctx.navigate,
  useSearch: () => ctx.search,
}));
vi.mock("sonner", () => ({ toast: ctx.toast }));
vi.mock("@/lib/utils/api", () => ({ saveAuthToken: ctx.saveAuthToken, getApiUrl: (p: string) => p, getAuthToken: () => null }));
vi.mock("@/shared/services/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/services/auth")>();
  return { ...actual, firstAccess: ctx.firstAccess };
});

import { Route } from "@/screens/(public)/convite-equipe";
import { FirstAccessError } from "@/shared/services/auth";

type Opts = { component: () => ReactNode; validateSearch: (raw: Record<string, unknown>) => unknown };
const opts = (Route as unknown as { options: Opts }).options;
const wrap = () =>
  render(createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { mutations: { retry: false } } }) }, createElement(opts.component)));

async function fill(user: ReturnType<typeof userEvent.setup>, code = "123456") {
  if (code) await user.type(screen.getByPlaceholderText("123456"), code);
  await user.type(screen.getByPlaceholderText("Como você se chama"), "Caio Souza");
  await user.type(screen.getByPlaceholderText("Mínimo 8 caracteres"), "senha-forte-1");
  await user.type(screen.getByPlaceholderText("Digite a senha novamente"), "senha-forte-1");
}
const submit = () => screen.getByRole("button", { name: /Concluir cadastro e entrar|Entrando/ });

beforeEach(() => {
  vi.clearAllMocks();
  ctx.search = { email: "caio@hypeapp.com.br" };
});

describe("Convite da equipe", () => {
  it("mostra o e-mail da URL travado", () => {
    wrap();
    const email = screen.getByDisplayValue("caio@hypeapp.com.br");
    expect(email).toBeDisabled();
  });

  it("sem e-mail na URL explica e leva ao login, sem formulário", () => {
    ctx.search = { email: "" };
    wrap();
    expect(screen.queryByPlaceholderText("123456")).toBeNull();
    expect(screen.getByText("Entrar")).toBeTruthy();
  });

  it("validateSearch só aceita e-mail em texto", () => {
    expect(opts.validateSearch({ email: " a@b.com " })).toEqual({ email: "a@b.com" });
    expect(opts.validateSearch({ email: 5 })).toEqual({ email: "" });
  });

  it("envia e-mail, código, senha e nome, guarda o token e vai para o início", async () => {
    ctx.firstAccess.mockResolvedValue({ token: "tok-1" });
    wrap();
    const user = userEvent.setup();
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(ctx.firstAccess).toHaveBeenCalledTimes(1));
    expect(ctx.firstAccess.mock.calls[0][0]).toEqual({
      email: "caio@hypeapp.com.br",
      code: "123456",
      password: "senha-forte-1",
      name: "Caio Souza",
    });
    await waitFor(() => expect(ctx.saveAuthToken).toHaveBeenCalledWith("tok-1"));
    expect(ctx.navigate).toHaveBeenLastCalledWith({ to: "/" });
  });

  it("valida código de 6 dígitos e nome antes de enviar", async () => {
    wrap();
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText("Mínimo 8 caracteres"), "senha-forte-1");
    await user.type(screen.getByPlaceholderText("Digite a senha novamente"), "senha-forte-1");
    await user.click(submit());
    expect(await screen.findByText("Código é obrigatório")).toBeTruthy();
    expect(screen.getByText("Informe seu nome")).toBeTruthy();
    expect(ctx.firstAccess).not.toHaveBeenCalled();
  });

  it("código inválido ou expirado mostra o aviso do convite e não guarda token", async () => {
    ctx.firstAccess.mockRejectedValue(new FirstAccessError({ status: 400, code: "BAD_REQUEST", messages: ["Código inválido ou expirado"] }));
    wrap();
    const user = userEvent.setup();
    await fill(user);
    await user.click(submit());
    expect(await screen.findByText(/O código está errado ou venceu/)).toBeTruthy();
    expect(ctx.saveAuthToken).not.toHaveBeenCalled();
  });
});

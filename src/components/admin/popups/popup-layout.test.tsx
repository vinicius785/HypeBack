/**
 * Pop-up em dois modos e cores do botão.
 *
 * O QUE PRECISA FUNCIONAR: escolher o modo quando a API aceita; no modo arte sumirem os campos que o
 * app não desenha e a descrição da imagem virar obrigatória; os pares de cor porem as duas cores; o
 * aviso de contraste aparecer com a razão medida, sem impedir nada.
 * O QUE NÃO PODE ACONTECER: oferecer o modo arte a um servidor que ainda não o tem, nem mandar os
 * campos novos para ele; salvar modo arte sem imagem ou sem descrição; o aviso de contraste bloquear.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ adminGet: vi.fn(), adminPostPlain: vi.fn(), adminPatchPlain: vi.fn(), adminDelete: vi.fn() }));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminGet: mocks.adminGet,
  adminPostPlain: mocks.adminPostPlain,
  adminPatchPlain: mocks.adminPatchPlain,
  adminDelete: mocks.adminDelete,
}));
vi.mock("@/hooks/admin/use-admin-queries", () => ({ useAdminList: () => ({ data: { data: [] }, isLoading: false }) }));

import type { PopupOptions } from "@/shared/popups.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { AdminPopupsPage } from "./popups-page";

const BASE: PopupOptions = {
  themes: ["light", "dark"],
  icons: ["gift"],
  screens_without_id: ["home", "wallet"],
  screens_with_id: [],
  external_url_hosts: [],
  reward_points: { min: 1, max: 100 },
};
/** Servidor atualizado: diz quais molduras aceita. */
const COM_MODOS: PopupOptions = { ...BASE, layouts: ["card", "art"] };
/** Servidor que já tem o campo, mas ainda não liberou a arte. */
const SO_MONTADO: PopupOptions = { ...BASE, layouts: ["card"] };

/** Pop-up guardado em arte, como a API o devolve. */
const POPUP_ARTE = {
  id: "p-arte",
  title: "Promo",
  body: null,
  image_url: "https://cdn.exemplo/arte.jpg",
  image_alt: "Arte da promo",
  layout: "art",
  icon: null,
  theme: "light",
  button_label: null,
  target: null,
  audience: "all",
  priority: 5,
  status: "published",
  starts_at: null,
  ends_at: null,
  reward_points: null,
  reward_label: null,
  button_color: null,
  button_text_color: null,
};

function abrir(options: PopupOptions) {
  mocks.adminGet.mockImplementation(async (path: string) => (path.endsWith("/options") ? options : []));
  return renderRoutes([{ path: "/", component: AdminPopupsPage }], "/");
}

beforeEach(() => {
  mocks.adminPostPlain.mockResolvedValue({ id: "p1" });
  mocks.adminPatchPlain.mockResolvedValue({ id: "p-arte" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function novoPopup(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: /Novo pop-up/ }));
  return screen.findByRole("dialog", { name: "Novo pop-up" });
}

describe("Pop-up em dois modos", () => {
  it("servidor que não oferece arte abre um pop-up de arte como montado, sem prender ninguém", async () => {
    const user = userEvent.setup();
    mocks.adminGet.mockImplementation(async (path: string) => (path.endsWith("/options") ? SO_MONTADO : [POPUP_ARTE]));
    renderRoutes([{ path: "/", component: AdminPopupsPage }], "/");

    await user.click(await screen.findByRole("button", { name: /Ações de/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar pop-up" });

    // sem a moldura de arte entre as aceitas, a tela toda volta a ser a de sempre
    expect(within(dialog).queryByRole("radiogroup", { name: "Modo" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("radiogroup", { name: "Fundo" })).toBeInTheDocument();
    expect(dialog.querySelector(".adm-pop-card")).not.toHaveAttribute("data-arte", "true");

    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.click(within(dialog).getByRole("button", { name: /Salvar/ }));

    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalled());
    const corpo = mocks.adminPatchPlain.mock.calls[0][1];
    // o modo que o servidor não aceita não é reenviado como se fosse escolha da pessoa
    expect(corpo.layout).toBe("card");
  });


  it("sem `layouts`, o servidor é antigo: nem seletor de modo, nem campos novos no envio", async () => {
    const user = userEvent.setup();
    abrir(BASE);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    expect(within(dialog).queryByRole("radiogroup", { name: "Modo" })).not.toBeInTheDocument();
    // a descrição da imagem é do passo 1 e também não pode aparecer
    expect(within(dialog).queryByLabelText(/Descrição da imagem/)).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Título/), "Aviso");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    // o seletor de cor vive no passo 2: a asserção tem de ser feita AQUI, não antes
    await within(dialog).findByLabelText(/Texto do botão/);
    expect(within(dialog).queryByRole("radiogroup", { name: "Cor do botão" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Criar pop-up" }));

    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalled());
    const corpo = mocks.adminPostPlain.mock.calls[0][1] as Record<string, unknown>;
    for (const campo of ["layout", "image_alt", "button_color", "button_text_color"]) {
      expect(corpo, `mandou ${campo} a um servidor que não o tem`).not.toHaveProperty(campo);
    }
  });

  it("no modo arte somem os campos que o app não desenha", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    // modo montado: fundo e ícone estão lá
    expect(within(dialog).getByRole("radiogroup", { name: "Fundo" })).toBeInTheDocument();
    expect(within(dialog).getByRole("radiogroup", { name: "Ícone" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("radio", { name: /Arte/ }));

    // a prévia acompanha o modo mesmo antes de existir imagem: não mostra cartão montado
    expect(dialog.querySelector(".adm-pop-card")).toHaveAttribute("data-arte", "true");
    expect(within(dialog).queryByRole("radiogroup", { name: "Fundo" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("radiogroup", { name: "Ícone" })).not.toBeInTheDocument();
    // a descrição da imagem passa a existir, e sem "opcional"
    expect(within(dialog).getByLabelText(/Descrição da imagem/)).toBeInTheDocument();
    expect(within(dialog).getByText(/único texto que chega a quem usa leitor de tela/)).toBeInTheDocument();
  });

  it("modo arte não passa sem imagem nem sem descrição", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    await user.click(within(dialog).getByRole("radio", { name: /Arte/ }));
    await user.type(within(dialog).getByLabelText(/Título/), "Arte da Black Friday");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));

    expect(await within(dialog).findByText(/No modo arte a imagem é obrigatória/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Descreva a imagem/)).toBeInTheDocument();
    // e continua no passo 1: não deixou seguir
    expect(within(dialog).getByLabelText(/Título/)).toBeInTheDocument();
  });

  it("sem botão não há cor para escolher", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    await user.type(within(dialog).getByLabelText(/Título/), "Sem botão");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await within(dialog).findByLabelText(/Texto do botão/);

    // cor é cor de botão: sem botão, o seletor fica travado e a tela diz por quê
    expect(within(dialog).getByRole("radio", { name: "Roxo da marca" })).toBeDisabled();
    expect(within(dialog).getByText(/Preencha o texto do botão.*para escolher a cor/)).toBeInTheDocument();
  });

  it("o par pronto põe as duas cores, e elas vão no envio", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    await user.type(within(dialog).getByLabelText(/Título/), "Com cor");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.type(await within(dialog).findByLabelText(/Texto do botão/), "Abrir");
    await user.selectOptions(within(dialog).getByLabelText("Para qual página vai"), "wallet");
    await user.click(within(dialog).getByRole("radio", { name: "Roxo da marca" }));

    // A cor chega ao botão pelas variáveis do cartão (a folha de estilo não carrega no teste, então
    // o que se confere é o que a prévia realmente escreve).
    const cartao = dialog.querySelector(".adm-pop-card") as HTMLElement;
    expect(cartao.style.getPropertyValue("--pc-btn")).toBe("#9e2cfa");
    expect(cartao.style.getPropertyValue("--pc-btn-ink")).toBe("#ffffff");

    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Criar pop-up" }));
    await waitFor(() =>
      expect(mocks.adminPostPlain).toHaveBeenCalledWith(
        "/admin/popups",
        expect.objectContaining({ layout: "card", button_color: "#9e2cfa", button_text_color: "#ffffff" }),
      ),
    );
  });

  it("branco no branco avisa com a razão medida, e deixa salvar assim mesmo", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    await user.type(within(dialog).getByLabelText(/Título/), "Botão invisível");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.type(await within(dialog).findByLabelText(/Texto do botão/), "Abrir");
    await user.selectOptions(within(dialog).getByLabelText("Para qual página vai"), "wallet");

    await user.click(within(dialog).getByRole("radio", { name: "Outra cor" }));
    await user.type(await within(dialog).findByLabelText(/Fundo do botão/), "#ffffff");
    await user.type(within(dialog).getByLabelText(/Cor do texto do botão/), "#ffffff");

    expect(await within(dialog).findByText(/Contraste de 1,0:1/)).toBeInTheDocument();

    // avisa, não bloqueia
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Criar pop-up" }));
    await waitFor(() =>
      expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/popups", expect.objectContaining({ button_color: "#ffffff", button_text_color: "#ffffff" })),
    );
  });

  it("hex torto tem mensagem no campo", async () => {
    const user = userEvent.setup();
    abrir(COM_MODOS);
    const dialog = await novoPopup(user);
    await within(dialog).findByRole("radio", { name: "gift" });

    await user.type(within(dialog).getByLabelText(/Título/), "Cor errada");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    // o botão vem primeiro: é ele que libera a escolha de cor
    await user.type(await within(dialog).findByLabelText(/Texto do botão/), "Abrir");
    await user.selectOptions(within(dialog).getByLabelText("Para qual página vai"), "wallet");
    await user.click(within(dialog).getByRole("radio", { name: "Outra cor" }));
    await user.type(await within(dialog).findByLabelText(/Fundo do botão/), "roxo");
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));

    expect(await within(dialog).findByText("Use 6 dígitos, como #ff8800.")).toBeInTheDocument();
  });
});

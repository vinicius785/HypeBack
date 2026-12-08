/**
 * "Novo item" do marketplace, em três passos.
 *
 * O QUE PRECISA FUNCIONAR: andar pelos três passos; o passo atual anunciado; voltar para um passo já visto;
 * gravar o item com o que foi preenchido.
 * O QUE NÃO PODE ACONTECER: avançar deixando para trás campo obrigatório vazio; pular pela trilha um passo do
 * meio por validar; mandar benefício digital num item físico.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createMarketItem: vi.fn(), updateMarketItem: vi.fn(), listMarketItems: vi.fn() }));

vi.mock("@/shared/services/admin-marketplace", () => ({
  createMarketItem: mocks.createMarketItem,
  updateMarketItem: mocks.updateMarketItem,
  listMarketItems: mocks.listMarketItems,
  deleteMarketItem: vi.fn(),
}));

import type { MarketItem } from "@/shared/marketplace.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { ItemDialog } from "./item-dialog";

function render(item?: MarketItem) {
  return renderRoutes([{ path: "/admin/marketplace", component: () => <ItemDialog item={item} onClose={() => {}} /> }], "/admin/marketplace");
}

/** Um item físico já salvo: é por ele que se chega a um item digital sem benefício escolhido. */
const PHYSICAL: MarketItem = {
  id: "mk-1",
  title: "Camiseta Hype",
  short_description: "Camiseta preta com a marca.",
  about: "",
  kind: "physical",
  cost_points: 1200,
  images: [],
  stock: null,
  min_plan: "free",
  featured: false,
  active: true,
  details: [],
  per_creator_limit: null,
  digital_action: null,
  redeemed: 0,
};

/** A trilha de passos é um grupo nomeado: é por ela que se sabe em qual passo a pessoa está. */
const steps = () => screen.getByRole("group", { name: "Passos do item" });
const current = () => within(steps()).getByRole("button", { current: "step" });

beforeEach(() => {
  mocks.createMarketItem.mockReset();
  mocks.updateMarketItem.mockReset();
  mocks.listMarketItems.mockResolvedValue([]);
  mocks.createMarketItem.mockResolvedValue({ id: "mk-9" });
});
afterEach(cleanup);

describe("novo item do marketplace", () => {
  it("abre no primeiro passo e anuncia qual é", async () => {
    render();

    expect(await screen.findByRole("heading", { name: "Novo item" })).toBeInTheDocument();
    expect(current()).toHaveTextContent("O item");
    // No primeiro passo não há para onde voltar: o rodapé mostra a dica do passo.
    expect(screen.getByText("Nome, tipo e custo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Voltar/ })).not.toBeInTheDocument();
  });

  it("não avança com o título e a descrição vazios", async () => {
    render();

    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }));

    expect(current()).toHaveTextContent("O item");
    expect(screen.getByText("Informe o título")).toBeInTheDocument();
    expect(screen.getByText("Escreva uma descrição curta")).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveAttribute("aria-invalid", "true");
    // O foco vai para o primeiro campo com problema: senão fica no "Continuar" e nada é anunciado.
    expect(screen.getByLabelText("Título")).toHaveFocus();
  });

  it("pela trilha, pular para o terceiro passo para no segundo, que ficou pela metade", async () => {
    render();

    await userEvent.type(await screen.findByLabelText("Título"), "Camiseta Hype");
    await userEvent.type(screen.getByLabelText("Descrição curta"), "Camiseta preta.");
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    // Uma linha de informação com rótulo e sem valor: o erro é do 2º passo.
    await userEvent.click(screen.getByRole("button", { name: "Duração" }));
    await userEvent.click(screen.getByRole("button", { name: /Voltar/ }));
    expect(current()).toHaveTextContent("O item");

    await userEvent.click(within(steps()).getByRole("button", { name: /Regras/ }));

    expect(current()).toHaveTextContent("Como aparece");
    expect(screen.getByText("Preencha o rótulo e o valor, ou apague a linha")).toBeInTheDocument();
  });

  it("anda os três passos e grava o que foi preenchido", async () => {
    render();

    await userEvent.type(await screen.findByLabelText("Título"), "Camiseta Hype");
    await userEvent.type(screen.getByLabelText("Descrição curta"), "Camiseta preta com a marca.");
    await userEvent.click(screen.getByRole("button", { name: "Produto físico" }));
    await userEvent.clear(screen.getByLabelText("Custo em Hype Points"));
    await userEvent.type(screen.getByLabelText("Custo em Hype Points"), "1200");

    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(current()).toHaveTextContent("Como aparece");

    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(current()).toHaveTextContent("Regras");

    await userEvent.click(screen.getByRole("button", { name: /Criar item/ }));

    await waitFor(() => expect(mocks.createMarketItem).toHaveBeenCalled());
    const body = mocks.createMarketItem.mock.calls[0][0];
    expect(body).toMatchObject({ title: "Camiseta Hype", kind: "physical", cost_points: 1200 });
    // Item físico não leva benefício digital nenhum, mesmo tendo começado como digital.
    expect(body.digital_action).toBeNull();
  });

  it("voltar para um passo já visto é livre", async () => {
    render();

    await userEvent.type(await screen.findByLabelText("Título"), "Camiseta Hype");
    await userEvent.type(screen.getByLabelText("Descrição curta"), "Camiseta preta.");
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(current()).toHaveTextContent("Como aparece");

    await userEvent.click(screen.getByRole("button", { name: /Voltar/ }));

    expect(current()).toHaveTextContent("O item");
    expect(screen.getByLabelText("Título")).toHaveValue("Camiseta Hype");
  });

  it("no item digital, o benefício aparece no terceiro passo", async () => {
    render();

    await userEvent.type(await screen.findByLabelText("Título"), "7 dias de Pro");
    await userEvent.type(screen.getByLabelText("Descrição curta"), "Uma semana de Pro.");
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    expect(screen.getByRole("group", { name: "O que o criador recebe" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Grupo exclusivo" }));

    // Sem o identificador do grupo, gravar não sai do lugar — e o foco vai para o campo, não para o primeiro
    // botão da caixa: um Espaço em "Cupom" trocaria o benefício e faria o erro sumir.
    await userEvent.click(screen.getByRole("button", { name: /Criar item/ }));
    expect(await screen.findByText("Informe o grupo exclusivo")).toBeInTheDocument();
    expect(screen.getByLabelText("Grupo exclusivo")).toHaveFocus();
    expect(mocks.createMarketItem).not.toHaveBeenCalled();
  });

  it("item físico salvo que vira digital: nenhum benefício aparece escolhido e o erro leva à escolha", async () => {
    render(PHYSICAL);

    expect(await screen.findByRole("heading", { name: "Editar item" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Benefício digital" }));
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    const benefit = screen.getByRole("group", { name: "O que o criador recebe" });
    for (const chip of within(benefit).getAllByRole("button")) expect(chip).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(screen.getByRole("button", { name: /Salvar/ }));

    expect(await screen.findByText("Escolha o benefício")).toBeInTheDocument();
    expect(within(benefit).getAllByRole("button")[0]).toHaveFocus();
    expect(mocks.updateMarketItem).not.toHaveBeenCalled();
  });
});

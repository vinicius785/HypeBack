/**
 * "Novo desafio" dos Hype Points, em três passos.
 *
 * O QUE PRECISA FUNCIONAR: andar pelos três passos; o resumo da regra no rodapé a partir do 2º; gravar com as
 * datas viradas em ISO e os passos quebrados por linha.
 * O QUE NÃO PODE ACONTECER: avançar sem o que o passo exige; pular pela trilha um passo do meio por validar;
 * prêmio acima do teto passar.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createChallenge: vi.fn(), updateChallenge: vi.fn(), listChallenges: vi.fn() }));

vi.mock("@/shared/services/admin-challenges", () => ({
  createChallenge: mocks.createChallenge,
  updateChallenge: mocks.updateChallenge,
  listChallenges: mocks.listChallenges,
  deleteChallenge: vi.fn(),
}));

import { CHALLENGE_REWARD_CAP } from "@/shared/hype-points.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { ChallengeDialog } from "./challenge-dialog";

function render() {
  return renderRoutes([{ path: "/admin/desafios", component: () => <ChallengeDialog onClose={() => {}} /> }], "/admin/desafios");
}

const steps = () => screen.getByRole("group", { name: "Passos do desafio" });
const stepButton = (name: RegExp) => within(steps()).getByRole("button", { name });
const current = () => within(steps()).getByRole("button", { current: "step" });

/** Preenche o 1º passo e para no 2º. */
async function toRule() {
  await userEvent.type(await screen.findByLabelText("Título"), "Envie 3 conteúdos no mês");
  await userEvent.type(screen.getByLabelText("Descrição"), "Três conteúdos em campanhas.");
  await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));
}

beforeEach(() => {
  mocks.createChallenge.mockReset();
  mocks.updateChallenge.mockReset();
  mocks.listChallenges.mockResolvedValue([]);
  mocks.createChallenge.mockResolvedValue({ id: "ch-9" });
});
afterEach(cleanup);

describe("novo desafio", () => {
  it("não avança sem título e descrição", async () => {
    render();

    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }));

    expect(current()).toHaveTextContent("O desafio");
    expect(screen.getByText("Informe o título")).toBeInTheDocument();
    expect(screen.getByText("Escreva uma descrição")).toBeInTheDocument();
  });

  it("no segundo passo, a meta ganha a unidade da ação escolhida", async () => {
    render();
    await toRule();

    expect(current()).toHaveTextContent("A regra");
    // Antes de escolher a ação, a meta não tem unidade.
    expect(screen.getByLabelText("Meta")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Enviar conteúdo" }));

    expect(screen.getByLabelText("Meta (conteúdos)")).toBeInTheDocument();
    expect(screen.getByText(/Conta cada conteúdo que o criador envia/)).toBeInTheDocument();
  });

  it("o resumo da regra aparece no rodapé a partir do segundo passo", async () => {
    render();

    // Depois do `findBy`: sem ele a asserção passaria só porque o diálogo ainda não montou.
    await screen.findByLabelText("Título");
    expect(screen.queryByText(/= 100 pontos/)).not.toBeInTheDocument();
    await toRule();
    await userEvent.click(screen.getByRole("button", { name: "Enviar conteúdo" }));
    await userEvent.clear(screen.getByLabelText("Meta (conteúdos)"));
    await userEvent.type(screen.getByLabelText("Meta (conteúdos)"), "3");

    expect(screen.getByText("Enviar conteúdo × 3 = 100 pontos")).toBeInTheDocument();
  });

  it("prêmio acima do teto segura o passo", async () => {
    render();
    await toRule();
    await userEvent.click(screen.getByRole("button", { name: "Enviar conteúdo" }));
    await userEvent.clear(screen.getByLabelText("Prêmio em pontos"));
    await userEvent.type(screen.getByLabelText("Prêmio em pontos"), String(CHALLENGE_REWARD_CAP + 1));

    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    expect(current()).toHaveTextContent("A regra");
    expect(screen.getByText(`O teto é ${CHALLENGE_REWARD_CAP} pontos por período`)).toBeInTheDocument();
  });

  it("grava com as datas em ISO e os passos quebrados por linha", async () => {
    render();
    await toRule();
    await userEvent.click(screen.getByRole("button", { name: "Enviar conteúdo" }));
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    expect(current()).toHaveTextContent("Quando e mais");
    await userEvent.type(screen.getByLabelText("Início"), "2027-01-01");
    await userEvent.type(screen.getByLabelText("Fim"), "2027-01-31");
    await userEvent.type(screen.getByLabelText("Passos, um por linha"), "Entre numa campanha\nGrave o conteúdo");

    await userEvent.click(screen.getByRole("button", { name: /Criar desafio/ }));

    await waitFor(() => expect(mocks.createChallenge).toHaveBeenCalled());
    const body = mocks.createChallenge.mock.calls[0][0];
    expect(body).toMatchObject({ title: "Envie 3 conteúdos no mês", metric: "content", unit: "conteúdos" });
    expect(body.steps).toEqual(["Entre numa campanha", "Grave o conteúdo"]);
    // O ISO é montado no fuso de quem preenche: em Brasília, 31/01 23:59 já é 01/02 em UTC. O que precisa valer
    // é o instante — primeiro segundo do primeiro dia, último do último —, não o texto da string.
    const starts = new Date(body.starts_at);
    const ends = new Date(body.ends_at);
    expect([starts.getFullYear(), starts.getMonth(), starts.getDate(), starts.getHours()]).toEqual([2027, 0, 1, 0]);
    expect([ends.getFullYear(), ends.getMonth(), ends.getDate(), ends.getHours()]).toEqual([2027, 0, 31, 23]);
  });

  it("gravar sem as datas segura o passo e leva o foco ao campo", async () => {
    render();
    await toRule();
    await userEvent.click(screen.getByRole("button", { name: "Enviar conteúdo" }));
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    await userEvent.click(screen.getByRole("button", { name: /Criar desafio/ }));

    expect(current()).toHaveTextContent("Quando e mais");
    expect(screen.getByText("Informe o início")).toBeInTheDocument();
    expect(screen.getByLabelText("Início")).toHaveFocus();
    expect(mocks.createChallenge).not.toHaveBeenCalled();
  });

  it("pela trilha, pular do primeiro ao terceiro passo para no segundo, que está incompleto", async () => {
    render();
    await userEvent.type(await screen.findByLabelText("Título"), "Envie 3 conteúdos no mês");
    await userEvent.type(screen.getByLabelText("Descrição"), "Três conteúdos em campanhas.");

    await userEvent.click(stepButton(/Quando e mais/));

    // O passo do meio nunca foi preenchido: a trilha para nele, não no destino.
    expect(current()).toHaveTextContent("A regra");
    expect(screen.getByText("Escolha o que o criador precisa fazer")).toBeInTheDocument();
  });
});

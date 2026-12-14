import type { UseQueryResult } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AdminFigure, AdminOverview, AdminSubscriptionFigures } from "@/shared/admin-platform.types";

import { DashboardSubscriptions } from "./dashboard-subscriptions";

const n = (value: number | null, kind: AdminFigure["kind"] = "stock"): AdminFigure => ({
  value,
  unit: "count",
  kind,
  definition: `regra de ${value ?? "nada"}`,
});

/** A consulta como a tela a recebe. Só o que o componente lê; o resto do `UseQueryResult` não entra em jogo. */
const consulta = (over: { data?: AdminOverview; isPending?: boolean; isError?: boolean } = {}) =>
  ({ data: undefined, isPending: false, isError: false, ...over }) as UseQueryResult<AdminOverview, unknown>;

const publico = (over: Partial<AdminSubscriptionFigures> = {}): AdminSubscriptionFigures => ({
  paying: n(12),
  courtesy: n(3),
  new_in_period: n(4),
  past_due: n(1),
  pending_change: n(2),
  ...over,
});

const comAssinaturas = (over: Partial<NonNullable<AdminOverview["subscriptions"]>> = {}) =>
  ({ subscriptions: { workspace: publico(), user: publico({ paying: n(840) }), ...over } }) as AdminOverview;

describe("Assinaturas no Dashboard", () => {
  it("sem o campo do servidor, diz que não medimos — e não mostra número nenhum", () => {
    render(<DashboardSubscriptions query={consulta({ data: {} as AdminOverview })} />);
    expect(screen.getByText("Ainda não medimos as assinaturas")).toBeInTheDocument();
    // Nenhuma célula: a faixa inteira fica de fora, em vez de cinco "Não apurado" parecendo defeito.
    expect(screen.queryByText("Pagando")).not.toBeInTheDocument();
  });

  it("mostra uma faixa para as marcas e outra para os criadores, com os números de cada", () => {
    render(<DashboardSubscriptions query={consulta({ data: comAssinaturas() })} />);
    const marcas = screen.getByText("Marcas").closest(".adm-gr-kpi") as HTMLElement;
    const criadores = screen.getByText("Criadores").closest(".adm-gr-kpi") as HTMLElement;
    expect(within(marcas).getByText("12")).toBeInTheDocument();
    // Os criadores não herdam o número das marcas: cada faixa lê o seu público.
    expect(within(criadores).getByText("840")).toBeInTheDocument();
    expect(within(criadores).queryByText("12")).not.toBeInTheDocument();
    expect(screen.queryByText("Ainda não medimos as assinaturas")).not.toBeInTheDocument();
  });

  it("enquanto carrega, não diz que o servidor não envia — mostra esqueleto", () => {
    render(<DashboardSubscriptions query={consulta({ isPending: true })} />);
    expect(screen.getByLabelText("Carregando")).toBeInTheDocument();
    expect(screen.queryByText("Ainda não medimos as assinaturas")).not.toBeInTheDocument();
  });

  it("falha na consulta não vira 'o servidor não envia': a seção sai de cena, e o Resumo mostra o erro", () => {
    const { container } = render(<DashboardSubscriptions query={consulta({ isError: true })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("se a API mandar só um público, o outro vira linha honesta e a tela não cai", () => {
    const meio = { subscriptions: { workspace: publico() } } as AdminOverview;
    render(<DashboardSubscriptions query={consulta({ data: meio })} />);
    expect(screen.getByText("Criadores: ainda não medimos.")).toBeInTheDocument();
    // E as marcas continuam na tela: meio contrato não apaga a metade que veio.
    const marcas = screen.getByText("Marcas").closest(".adm-gr-kpi") as HTMLElement;
    expect(within(marcas).getByText("12")).toBeInTheDocument();
  });

  it("número que o servidor não apura vira 'Não apurado', nunca zero", () => {
    render(<DashboardSubscriptions query={consulta({ data: comAssinaturas({ workspace: publico({ past_due: n(null, "unavailable") }) }) })} />);
    const marcas = screen.getByText("Marcas").closest(".adm-gr-kpi") as HTMLElement;
    const atraso = within(marcas).getByText("Em atraso").closest("div") as HTMLElement;
    expect(within(atraso).getByText("Não apurado")).toBeInTheDocument();
    // E só ali: a faixa dos criadores segue com o número dela.
    const criadores = screen.getByText("Criadores").closest(".adm-gr-kpi") as HTMLElement;
    expect(within(criadores).getByText("1")).toBeInTheDocument();
    expect(within(atraso).queryByText("0")).not.toBeInTheDocument();
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { StatePicker } from "./state-picker";

function Harness({ initial = "" }: { initial?: string }) {
  const [uf, setUf] = useState(initial);
  return (
    <div>
      <label htmlFor="uf">Estado</label>
      <StatePicker id="uf" value={uf} onChange={setUf} />
      <output aria-label="escolhido">{uf}</output>
    </div>
  );
}

describe("seletor de estado", () => {
  it("começa com 'Escolha o estado', abre com busca e a lista dos 27 estados", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const button = screen.getByLabelText("Estado");
    expect(button).toHaveTextContent("Escolha o estado");
    await user.click(button);
    expect(screen.getByRole("searchbox", { name: "Buscar estado" })).toBeInTheDocument();
    expect(within(screen.getByRole("listbox", { name: "Estados" })).getAllByRole("option")).toHaveLength(27);
  });

  it("busca por nome (sem acento) ou sigla e escolhe com o clique; a escolha aparece no botão e a lista fecha", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByLabelText("Estado"));
    await user.type(screen.getByRole("searchbox", { name: "Buscar estado" }), "sao pa");
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(1);
    await user.click(options[0]);
    expect(screen.getByLabelText("escolhido")).toHaveTextContent("SP");
    expect(screen.getByLabelText("Estado")).toHaveTextContent("SP · São Paulo");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("teclado: setas e Enter escolhem; Esc fecha sem mudar; a escolha atual vem marcada", async () => {
    const user = userEvent.setup();
    render(<Harness initial="MG" />);
    await user.click(screen.getByLabelText("Estado"));
    expect(screen.getByRole("option", { name: /MG/ })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByLabelText("escolhido")).not.toHaveTextContent("MG");
    await user.click(screen.getByLabelText("Estado"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("busca sem resultado avisa", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByLabelText("Estado"));
    await user.type(screen.getByRole("searchbox", { name: "Buscar estado" }), "zzzz");
    expect(screen.getByText("Nenhum estado encontrado.")).toBeInTheDocument();
  });
});

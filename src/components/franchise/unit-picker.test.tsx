import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FranchiseUnit } from "@/shared/services/franchise";

import { UnitPicker } from "./unit-picker";

const unit = (i: number, city = "São Paulo", state = "SP"): FranchiseUnit => ({ id: `u${i}`, name: `Unidade ${["Alfa", "Beta", "Gama", "Delta", "Épsilon", "Zeta", "Eta"][i]}`, city, state });
const FEW = [unit(0), unit(1, "Recife", "PE"), unit(2, "Belo Horizonte", "MG")];
const MANY = [...FEW, unit(3), unit(4), unit(5), unit(6)];

describe("seletor de unidade", () => {
  it("mostra a unidade atual (nome e cidade) e abre a lista com a atual marcada; sem busca quando há poucas unidades", async () => {
    const user = userEvent.setup();
    render(<UnitPicker units={FEW} value="u1" onChange={() => undefined} />);
    const button = screen.getByRole("button", { name: "Unidade: Unidade Beta, Recife/PE" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    const list = screen.getByRole("listbox", { name: "Unidades" });
    expect(within(list).getAllByRole("option")).toHaveLength(3);
    expect(within(list).getByRole("option", { name: /Unidade Beta/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("searchbox", { name: "Buscar unidade" })).toBeNull();
  });

  it("escolher uma unidade avisa e fecha a lista", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<UnitPicker units={FEW} value="u0" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /^Unidade:/ }));
    await user.click(screen.getByRole("option", { name: /Unidade Gama/ }));
    expect(onChange).toHaveBeenCalledWith("u2");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("com muitas unidades aparece a busca (por nome ou cidade, sem acento) e dá para escolher com o teclado", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<UnitPicker units={MANY} value="u0" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /^Unidade:/ }));
    const search = screen.getByRole("searchbox", { name: "Buscar unidade" });
    await user.type(search, "belo horizonte");
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
    await user.clear(search);
    await user.type(search, "epsilon");
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /Épsilon/ })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("u4");
    await user.click(screen.getByRole("button", { name: /^Unidade:/ }));
    await user.type(screen.getByRole("searchbox", { name: "Buscar unidade" }), "zzz");
    expect(screen.getByText("Nenhuma unidade encontrada.")).toBeInTheDocument();
  });

  it("Esc e clicar fora fecham a lista", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <UnitPicker units={FEW} value="u0" onChange={() => undefined} />
        <p>fora</p>
      </div>,
    );
    await user.click(screen.getByRole("button", { name: /^Unidade:/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Unidade:/ }));
    await user.click(screen.getByText("fora"));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("enquanto as unidades não chegam o botão fica desabilitado", () => {
    render(<UnitPicker units={undefined} value={null} onChange={() => undefined} />);
    expect(screen.getByRole("button", { name: "Unidade: carregando" })).toBeDisabled();
  });
});

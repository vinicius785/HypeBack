import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LivePollCard, PollBuilder, toLivePoll, validateChatFile } from "./live-chat-extras";

describe("enquetes e arquivos do chat da live", () => {
  it("o cartão calcula a porcentagem por opção e o total de votos", () => {
    render(<LivePollCard poll={{ id: "1", question: "Tema?", status: "open", options: [{ id: "a", text: "Bastidores", votes: 3 }, { id: "b", text: "Dicas", votes: 1 }] }} />);
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText(/4 votos/)).toBeInTheDocument();
  });

  it("o construtor pede pergunta e duas opções antes de liberar o Publicar, e entrega a enquete", () => {
    const onSubmit = vi.fn();
    render(<PollBuilder onClose={vi.fn()} onSubmit={onSubmit} />);
    const publish = screen.getByRole("button", { name: "Publicar" });
    expect(publish).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Pergunta da enquete"), { target: { value: "Qual tema?" } });
    fireEvent.change(screen.getByLabelText("Opção 1"), { target: { value: "A" } });
    expect(publish).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Opção 2"), { target: { value: "B" } });
    expect(publish).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Opção$/ }));
    expect(screen.getByLabelText("Opção 3")).toBeInTheDocument();
    fireEvent.click(publish);
    expect(onSubmit).toHaveBeenCalledWith({ question: "Qual tema?", options: ["A", "B"], durationSeconds: 180 });
  });

  it("converte a enquete da API: opções por rótulo e segundos restantes só enquanto aberta", () => {
    const dto = { id: "p", question: "Q?", status: "open" as const, ends_at: new Date(Date.now() + 90_000).toISOString(), total_votes: 3, created_at: "", closed_at: null, options: [{ id: "a", label: "Sim", votes: 2, percent: 67 }, { id: "b", label: "Não", votes: 1, percent: 33 }] };
    const open = toLivePoll(dto);
    expect(open.options[0]).toEqual({ id: "a", text: "Sim", votes: 2 });
    expect(open.secondsLeft).toBeGreaterThan(80);
    expect(toLivePoll({ ...dto, status: "closed" }).secondsLeft).toBeNull();
  });

  it("valida o arquivo: até 10 MB e imagem ou PDF", () => {
    expect(validateChatFile(new File(["x"], "a.pdf", { type: "application/pdf" }))).toBeNull();
    expect(validateChatFile(new File(["x"], "a.zip", { type: "application/zip" }))).toMatch(/imagem/);
    const big = new File([new Uint8Array(11 * 1024 * 1024)], "b.png", { type: "image/png" });
    expect(validateChatFile(big)).toMatch(/10 MB/);
  });
});

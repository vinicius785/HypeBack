/**
 * O formulário das novidades do app.
 *
 * O QUE PRECISA FUNCIONAR: aceitar a versão nas duas escritas que a API aceita; barrar item vazio
 * apontando QUAL; mandar a lista inteira, na ordem da tela; saber quando há coisa não salva.
 * O QUE NÃO PODE ACONTECER: deixar passar o que a API recusaria depois — a pessoa pode ter escrito
 * dez itens, e um erro genérico não diz em qual deles está o problema.
 */
import { describe, expect, it } from "vitest";

import {
  buildReleaseNoteBody,
  canPublish,
  draftFromNote,
  emptyItem,
  EMPTY_RELEASE_NOTE_DRAFT,
  isDirty,
  moveItem,
  releaseNoteErrors,
  RELEASE_NOTE_TEXT_MAX,
} from "./release-note-form";
import type { ReleaseNote } from "@/shared/release-notes.types";

const item = (text: string, kind: "feature" | "improvement" | "fix" | null = null) => ({ ...emptyItem(), text, kind });
const draft = (patch = {}) => ({ ...EMPTY_RELEASE_NOTE_DRAFT, version: "2.1.0", items: [item("A busca ficou mais rápida")], ...patch });

const NOTE: ReleaseNote = {
  id: "v1",
  version: "2.1.0",
  title: "Mais rápido",
  status: "draft",
  published_at: null,
  items: [
    { id: "i1", text: "A busca ficou mais rápida", kind: "improvement" },
    { id: "i2", text: "Corrigimos o envio de foto", kind: "fix" },
  ],
  created_at: "2026-12-16T10:00:00.000Z",
  updated_at: "2026-12-16T10:00:00.000Z",
};

describe("formulário das novidades", () => {
  it("aceita a versão nas duas escritas que a API aceita, e recusa o resto", () => {
    expect(releaseNoteErrors(draft({ version: "2.1.0" })).version).toBeUndefined();
    expect(releaseNoteErrors(draft({ version: "2.1" })).version).toBeUndefined();
    expect(releaseNoteErrors(draft({ version: "" })).version).toMatch(/Informe a versão/);
    for (const torta of ["2", "2.1.0.4", "v2.1", "dois.um", "2,1"]) {
      expect(releaseNoteErrors(draft({ version: torta })).version, torta).toMatch(/números separados por ponto/);
    }
  });

  it("o item vazio é barrado, e o erro diz qual linha", () => {
    const vazio = item("  ");
    const errors = releaseNoteErrors(draft({ items: [item("vale"), vazio] }));
    expect(errors[`item:${vazio.key}`]).toMatch(/Escreva a novidade/);
    // a linha boa não é acusada junto
    expect(Object.keys(errors)).toHaveLength(1);
  });

  it("passar do teto tem a frase da casa", () => {
    const longo = item("x".repeat(RELEASE_NOTE_TEXT_MAX + 1));
    expect(releaseNoteErrors(draft({ items: [longo] }))[`item:${longo.key}`]).toBe(`No máximo ${RELEASE_NOTE_TEXT_MAX} caracteres.`);
    expect(releaseNoteErrors(draft({ title: "t".repeat(81) })).title).toMatch(/80 caracteres/);
  });

  it("o envio leva a lista inteira, na ordem da tela, com o texto aparado", () => {
    const body = buildReleaseNoteBody(draft({ version: " 2.1 ", title: "  ", items: [item("  primeira  ", "feature"), item("segunda")] }));
    expect(body).toEqual({
      version: "2.1",
      title: null,
      items: [
        { text: "primeira", kind: "feature" },
        { text: "segunda", kind: null },
      ],
    });
  });

  it("mover troca de lugar e não mexe na lista que recebeu", () => {
    const lista = [item("a"), item("b"), item("c")];
    const movida = moveItem(lista, 2, 1);
    expect(movida.map((i) => i.text)).toEqual(["a", "c", "b"]);
    expect(lista.map((i) => i.text)).toEqual(["a", "b", "c"]);
    // fora da lista não faz nada
    expect(moveItem(lista, 0, -1)).toBe(lista);
    expect(moveItem(lista, 2, 3)).toBe(lista);
  });

  it("sabe quando há coisa não salva — inclusive só a ordem trocada", () => {
    const base = draftFromNote(NOTE);
    expect(isDirty(base, base)).toBe(false);
    expect(isDirty({ ...base, items: moveItem(base.items, 0, 1) }, base)).toBe(true);
    expect(isDirty({ ...base, title: "outro" }, base)).toBe(true);
    expect(isDirty({ ...base, items: [...base.items, emptyItem()] }, base)).toBe(true);
    // espaço em volta não conta como mudança
    expect(isDirty({ ...base, title: ` ${NOTE.title} ` }, base)).toBe(false);
  });

  it("versão sem novidade não pode ser publicada", () => {
    expect(canPublish(NOTE)).toBe(true);
    expect(canPublish({ ...NOTE, items: [] })).toBe(false);
  });
});

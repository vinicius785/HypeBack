/**
 * O formulário das novidades do app: rascunho, conferência e o corpo que vai para a API.
 *
 * O salvamento é ÚNICO — a versão e os itens dela vão juntos. Acrescentar, remover e reordenar item
 * mexem só neste rascunho; nada vai para o servidor antes de Salvar.
 */
import type {
  ReleaseNote,
  ReleaseNoteBody,
  ReleaseNoteKind,
  ReleaseNoteStatus,
} from "@/shared/release-notes.types";

/** Tetos do contrato da API. Passar deles é erro de campo, com a frase da casa. */
export const RELEASE_NOTE_TEXT_MAX = 300;
export const RELEASE_NOTE_TITLE_MAX = 80;
export const RELEASE_NOTE_ITEMS_MAX = 50;

export const RELEASE_NOTE_STATUS_LABEL: Record<ReleaseNoteStatus, string> = {
  draft: "Rascunho",
  published: "Publicada",
};

export const RELEASE_NOTE_KIND_LABEL: Record<ReleaseNoteKind, string> = {
  feature: "Novidade",
  improvement: "Melhoria",
  fix: "Correção",
};

/**
 * A mesma regra da API (`release-notes-rules.ts`): duas ou três partes, e o terceiro número vale 0.
 * Repetida aqui de propósito — a pessoa descobre o erro ao digitar, não depois de enviar.
 */
const VERSION = /^\d{1,4}\.\d{1,4}(\.\d{1,4})?$/;

/** O maior texto que a regra acima aceita: 4+1+4+1+4. Não é teto inventado, é o da própria regra. */
export const RELEASE_NOTE_VERSION_MAX = 14;

/** Item do rascunho. `key` é só daqui: serve para o React e para devolver o foco depois de mover. */
export interface ReleaseNoteDraftItem {
  key: string;
  text: string;
  kind: ReleaseNoteKind | null;
}

export interface ReleaseNoteDraft {
  version: string;
  title: string;
  items: ReleaseNoteDraftItem[];
}

let seq = 0;
/** Chave local nova. Não é id de servidor e nunca é enviada. */
export const newItemKey = () => `i${++seq}`;

export const emptyItem = (): ReleaseNoteDraftItem => ({ key: newItemKey(), text: "", kind: null });

export const EMPTY_RELEASE_NOTE_DRAFT: ReleaseNoteDraft = { version: "", title: "", items: [] };

export function draftFromNote(note: ReleaseNote): ReleaseNoteDraft {
  return {
    version: note.version,
    title: note.title ?? "",
    items: note.items.map((item) => ({ key: newItemKey(), text: item.text, kind: item.kind })),
  };
}

export type ReleaseNoteField = "version" | "title" | "items" | `item:${string}`;

/**
 * O que impede de salvar. Barra e explica, em vez de deixar a API recusar depois: a pessoa pode ter
 * escrito dez itens, e um 400 genérico não diz em qual deles está o problema.
 */
export function releaseNoteErrors(draft: ReleaseNoteDraft): Partial<Record<ReleaseNoteField, string>> {
  const errors: Partial<Record<ReleaseNoteField, string>> = {};

  const version = draft.version.trim();
  if (!version) errors.version = "Informe a versão, como 2.1.0.";
  else if (!VERSION.test(version)) errors.version = "Use números separados por ponto, como 2.1.0.";

  if (draft.title.trim().length > RELEASE_NOTE_TITLE_MAX) errors.title = `No máximo ${RELEASE_NOTE_TITLE_MAX} caracteres.`;

  if (draft.items.length > RELEASE_NOTE_ITEMS_MAX) errors.items = `No máximo ${RELEASE_NOTE_ITEMS_MAX} novidades por versão.`;

  for (const item of draft.items) {
    const text = item.text.trim();
    if (!text) errors[`item:${item.key}`] = "Escreva a novidade ou remova a linha.";
    else if (text.length > RELEASE_NOTE_TEXT_MAX) errors[`item:${item.key}`] = `No máximo ${RELEASE_NOTE_TEXT_MAX} caracteres.`;
  }

  return errors;
}

/** Dá para publicar? A API recusa versão sem item; aqui a pessoa vê antes de tentar. */
export const canPublish = (note: ReleaseNote) => note.items.length > 0;

/**
 * O corpo de criar ou editar. `items` vai SEMPRE: a tela edita a lista inteira, e mandar a lista é
 * como se diz "é esta". O texto é aparado; a categoria ausente vai como `null`.
 */
export function buildReleaseNoteBody(draft: ReleaseNoteDraft): ReleaseNoteBody {
  return {
    version: draft.version.trim(),
    title: draft.title.trim() || null,
    items: draft.items.map((item) => ({ text: item.text.trim(), kind: item.kind })),
  };
}

/** O rascunho mudou em relação ao que está guardado? Decide o aviso ao fechar. */
export function isDirty(draft: ReleaseNoteDraft, base: ReleaseNoteDraft): boolean {
  if (draft.version.trim() !== base.version.trim()) return true;
  if (draft.title.trim() !== base.title.trim()) return true;
  if (draft.items.length !== base.items.length) return true;
  return draft.items.some((item, index) => item.text.trim() !== base.items[index].text.trim() || item.kind !== base.items[index].kind);
}

/** Troca duas linhas de lugar. Devolve lista nova; não mexe na que recebeu. */
export function moveItem(items: ReleaseNoteDraftItem[], from: number, to: number): ReleaseNoteDraftItem[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

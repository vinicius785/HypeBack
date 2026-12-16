/**
 * Novidades do app ("O que mudou"), por versão.
 *
 * O app abre esta tela sozinho na primeira vez depois de atualizar e **guarda no aparelho** o que já
 * mostrou: a API não registra quem leu. Daí a consequência que a tela de cadastro precisa dizer em
 * voz alta — editar ou despublicar uma versão **não alcança quem já viu**.
 */

/** Categoria do item. Ausente (`null`) = o app mostra o texto puro, sem etiqueta. */
export type ReleaseNoteKind = "feature" | "improvement" | "fix";

export type ReleaseNoteStatus = "draft" | "published";

export interface ReleaseNoteItem {
  id: string;
  text: string;
  kind: ReleaseNoteKind | null;
}

export interface ReleaseNote {
  id: string;
  /** Sempre com três partes: a API normaliza `2.1` para `2.1.0`. */
  version: string;
  title: string | null;
  status: ReleaseNoteStatus;
  /**
   * NÃO é limpo ao despublicar: é o registro de quando esteve no ar. Uma versão despublicada volta a
   * ser rascunho com esta data preenchida, então quem desenha a coluna lê o `status` antes da data.
   */
  published_at: string | null;
  /** Na ordem em que o app mostra. */
  items: ReleaseNoteItem[];
  created_at: string;
  updated_at: string;
}

/** O que `GET /admin/release-notes/options` entrega: por ora, só as categorias que a API aceita. */
export interface ReleaseNoteOptions {
  kinds: ReleaseNoteKind[];
}

export interface ReleaseNoteItemBody {
  text: string;
  kind?: ReleaseNoteKind | null;
}

/**
 * O corpo de criar e editar. **`items` substitui a lista inteira**; omitir mantém a que está lá.
 * Não há campo de posição: a ordem do array é a ordem que o app mostra.
 */
export interface ReleaseNoteBody {
  version?: string;
  title?: string | null;
  items?: ReleaseNoteItemBody[];
}

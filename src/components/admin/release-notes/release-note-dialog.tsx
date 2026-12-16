import { useEffect, useId, useMemo, useRef, useState } from "react";

import { AdminConfirmDialog, AdminDialog, AdminErrorState, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useReleaseNoteMutations, useReleaseNoteOptions } from "@/hooks/admin/use-admin-release-notes";
import {
  buildReleaseNoteBody,
  draftFromNote,
  emptyItem,
  EMPTY_RELEASE_NOTE_DRAFT,
  isDirty,
  moveItem,
  releaseNoteErrors,
  RELEASE_NOTE_ITEMS_MAX,
  RELEASE_NOTE_KIND_LABEL,
  RELEASE_NOTE_TEXT_MAX,
  RELEASE_NOTE_TITLE_MAX,
  RELEASE_NOTE_VERSION_MAX,
  type ReleaseNoteDraft,
  type ReleaseNoteField,
} from "@/lib/admin/release-note-form";
import type { ReleaseNote, ReleaseNoteKind } from "@/shared/release-notes.types";

interface Props {
  /** Versão em edição; sem ela, é uma nova. */
  note?: ReleaseNote;
  onClose: () => void;
}

/**
 * Cadastro de uma versão de novidades: a versão, o título opcional e a lista de itens na ordem em que
 * o app mostra.
 *
 * **Salvamento único.** Acrescentar, remover e reordenar mexem só no rascunho; a API recebe a versão e
 * a lista inteira de uma vez (mandar `items` substitui a lista guardada). Por isso o aviso ao fechar
 * com coisa não salva: aqui a pessoa pode ter escrito dez itens, e fechar sem querer os perderia.
 */
export function ReleaseNoteDialog({ note, onClose }: Props) {
  const options = useReleaseNoteOptions();
  const { create, update } = useReleaseNoteMutations();
  const base = useMemo(() => (note ? draftFromNote(note) : EMPTY_RELEASE_NOTE_DRAFT), [note]);
  const [draft, setDraft] = useState<ReleaseNoteDraft>(base);
  const [tocados, setTocados] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const id = useId();

  const saving = create.isPending || update.isPending;
  const errors = releaseNoteErrors(draft);
  const sujo = isDirty(draft, base);
  const kinds: ReleaseNoteKind[] = options.data?.kinds ?? [];

  const patch = (parte: Partial<ReleaseNoteDraft>) => setDraft((atual) => ({ ...atual, ...parte }));
  const erro = (campo: ReleaseNoteField) => (tocados ? errors[campo] : undefined);
  const ids = {
    version: `${id}-version`,
    title: `${id}-title`,
  };

  /**
   * Mover para a ponta desabilita o botão que está com o foco, e o foco cai no nada. Depois de mover,
   * devolvemos: ao mesmo botão, senão a outro da mesma linha. É a lição da trilha das playlists, pelo
   * mesmo motivo de fundo e com causa diferente — lá os botões se desabilitam enquanto grava.
   */
  const foco = useRef<string | null>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const cabeca = useRef<HTMLHeadingElement>(null);
  const [passo, setPasso] = useState(0);
  useEffect(() => {
    const marca = foco.current;
    if (!marca) return;
    foco.current = null;
    const raiz = corpo.current;
    if (!raiz) return;
    const chave = marca.split(":")[1];
    // Em ordem: o mesmo botão; outro da mesma linha; qualquer um que tenha sobrado. Cada degrau
    // ANDA até achar um habilitado — pegar só o primeiro cairia justamente no que acabou de ser
    // desabilitado, que é o caso para o qual isto existe.
    for (const seletor of [`[data-foco="${marca}"]`, `[data-foco$=":${chave}"]`, "[data-foco]"]) {
      const vivo = [...raiz.querySelectorAll<HTMLButtonElement>(seletor)].find((botao) => !botao.disabled);
      if (vivo) {
        vivo.focus();
        return;
      }
    }
    // A linha era a última e sumiu: o título da seção, que nunca some.
    cabeca.current?.focus();
  }, [passo]);

  const mover = (de: number, para: number, chave: string, sentido: "cima" | "baixo") => {
    foco.current = `${sentido}:${chave}`;
    setPasso((n) => n + 1);
    patch({ items: moveItem(draft.items, de, para) });
  };

  const remover = (chave: string) => {
    foco.current = `tirar:${chave}`;
    setPasso((n) => n + 1);
    patch({ items: draft.items.filter((outro) => outro.key !== chave) });
  };

  const salvar = async () => {
    setTocados(true);
    if (Object.keys(releaseNoteErrors(draft)).length > 0) {
      // Num diálogo grande o campo com erro pode estar fora da vista, e o clique pareceria morto.
      adminToast.error("Corrija os campos destacados antes de continuar.");
      return;
    }
    const body = buildReleaseNoteBody(draft);
    try {
      if (note) await update.mutateAsync({ id: note.id, body });
      else await create.mutateAsync(body);
      adminToast.success(note ? "Versão salva." : "Versão criada.");
      onClose();
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível salvar a versão."));
    }
  };

  // Esc, o X e Cancelar passam por aqui. O clique no fundo o próprio `dirty` já segura.
  const pedirFechar = () => (sujo ? setDescartando(true) : onClose());

  const footer = (
    <>
      <button type="button" className="btn out" onClick={pedirFechar} disabled={saving}>
        Cancelar
      </button>
      <button type="button" className="btn" onClick={() => void salvar()} disabled={saving}>
        {saving ? "Salvando…" : note ? "Salvar alterações" : "Criar versão"}
      </button>
    </>
  );

  return (
    <>
      <AdminDialog
        open
        onClose={pedirFechar}
        title={note ? "Editar versão" : "Nova versão"}
        description="A ordem das novidades aqui é a ordem em que o app mostra."
        size="lg"
        busy={saving}
        dirty={sujo}
        footer={footer}
      >
        <div className="adm-rn-form" ref={corpo}>
          <div className="adm-2col">
            <div className="adm-field">
              <label htmlFor={ids.version}>Versão</label>
              <input
                id={ids.version}
                className="adm-input"
                placeholder="Ex.: 2.1.0"
                value={draft.version}
                maxLength={RELEASE_NOTE_VERSION_MAX}
                inputMode="decimal"
                autoComplete="off"
                data-adm-autofocus
                aria-invalid={erro("version") ? true : undefined}
                aria-describedby={erro("version") ? `${ids.version}-err` : undefined}
                onChange={(event) => patch({ version: event.target.value })}
              />
              <div className="adm-field-foot">
                {erro("version") ? (
                  <span id={`${ids.version}-err`} data-error="true">
                    {erro("version")}
                  </span>
                ) : (
                  <span>Como aparece na loja.</span>
                )}
              </div>
            </div>

            <div className="adm-field">
              <label htmlFor={ids.title}>
                Título da leva <span>(opcional)</span>
              </label>
              <input
                id={ids.title}
                className="adm-input"
                placeholder="Ex.: Mais rápido para publicar"
                value={draft.title}
                maxLength={RELEASE_NOTE_TITLE_MAX}
                autoComplete="off"
                aria-invalid={erro("title") ? true : undefined}
                aria-describedby={erro("title") ? `${ids.title}-err` : undefined}
                onChange={(event) => patch({ title: event.target.value })}
              />
              <div className="adm-field-foot">
                {erro("title") ? (
                  <span id={`${ids.title}-err`} data-error="true">
                    {erro("title")}
                  </span>
                ) : null}
                <span className="adm-field-count" data-over={draft.title.length > RELEASE_NOTE_TITLE_MAX ? "true" : undefined}>
                  {draft.title.length}/{RELEASE_NOTE_TITLE_MAX}
                </span>
              </div>
            </div>
          </div>

          <section className="adm-rn-sec">
            <header>
              {/* `tabIndex={-1}`: é o último lugar para onde o foco volta quando a linha que o tinha
                  sumiu e não sobrou nenhuma — o título nunca some. */}
              <h3 ref={cabeca} tabIndex={-1}>
                Novidades desta versão
              </h3>
              <span className="adm-field-count" data-over={draft.items.length > RELEASE_NOTE_ITEMS_MAX ? "true" : undefined}>
                {draft.items.length}/{RELEASE_NOTE_ITEMS_MAX}
              </span>
            </header>

            {options.error ? (
              <AdminErrorState
                compact
                error={options.error}
                message="Não foi possível carregar as categorias. As novidades podem ser escritas assim mesmo."
                onRetry={() => void options.refetch()}
                retrying={options.isRefetching}
              />
            ) : null}

            {draft.items.length === 0 ? (
              <p className="adm-rn-vazio">Nenhuma novidade nesta versão ainda. Uma versão sem novidade não pode ser publicada.</p>
            ) : (
              <ul className="adm-rn-items">
                {draft.items.map((item, index) => {
                  const errorItem = erro(`item:${item.key}`);
                  const campo = `${id}-item-${item.key}`;
                  return (
                    <li key={item.key}>
                      <span className="adm-rn-n">{index + 1}</span>
                      <div className="adm-rn-campo">
                        <input
                          id={campo}
                          className="adm-input"
                          placeholder="Ex.: A busca ficou mais rápida"
                          value={item.text}
                          maxLength={RELEASE_NOTE_TEXT_MAX}
                          autoComplete="off"
                          aria-label={`Novidade ${index + 1}`}
                          aria-invalid={errorItem ? true : undefined}
                          aria-describedby={errorItem ? `${campo}-err` : undefined}
                          onChange={(event) =>
                            patch({ items: draft.items.map((outro) => (outro.key === item.key ? { ...outro, text: event.target.value } : outro)) })
                          }
                        />
                        <div className="adm-field-foot">
                          {errorItem ? (
                            <span id={`${campo}-err`} data-error="true">
                              {errorItem}
                            </span>
                          ) : null}
                          <span className="adm-field-count" data-over={item.text.length > RELEASE_NOTE_TEXT_MAX ? "true" : undefined}>
                            {item.text.length}/{RELEASE_NOTE_TEXT_MAX}
                          </span>
                        </div>
                      </div>
                      <select
                        className="adm-input adm-rn-kind"
                        value={item.kind ?? ""}
                        disabled={options.isLoading}
                        aria-label={`Categoria da novidade ${index + 1}`}
                        onChange={(event) =>
                          patch({
                            items: draft.items.map((outro) =>
                              outro.key === item.key ? { ...outro, kind: (event.target.value || null) as ReleaseNoteKind | null } : outro,
                            ),
                          })
                        }
                      >
                        {/* Desabilitado enquanto carrega, para o texto ler como estado e não como
                            valor escolhido. É a forma de `popup-target-field.tsx:20`. */}
                        <option value="">{options.isLoading ? "Carregando categorias…" : "Sem categoria"}</option>
                        {/* A categoria guardada ainda não está na lista (carregando, ou a API mudou os
                            valores): ela entra como opção, senão o campo cairia em "Sem categoria" e
                            mostraria uma coisa enquanto o rascunho guarda outra. */}
                        {item.kind && !kinds.includes(item.kind) ? (
                          <option value={item.kind}>{RELEASE_NOTE_KIND_LABEL[item.kind] ?? item.kind}</option>
                        ) : null}
                        {kinds.map((kind) => (
                          <option key={kind} value={kind}>
                            {RELEASE_NOTE_KIND_LABEL[kind] ?? kind}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="adm-iconbtn"
                        data-foco={`cima:${item.key}`}
                        aria-label={`Mover a novidade ${index + 1} para cima`}
                        disabled={index === 0}
                        onClick={() => mover(index, index - 1, item.key, "cima")}
                      >
                        <I n="arrup" cls="sm" />
                      </button>
                      <button
                        type="button"
                        className="adm-iconbtn"
                        data-foco={`baixo:${item.key}`}
                        aria-label={`Mover a novidade ${index + 1} para baixo`}
                        disabled={index === draft.items.length - 1}
                        onClick={() => mover(index, index + 1, item.key, "baixo")}
                      >
                        <I n="arrdown" cls="sm" />
                      </button>
                      <button
                        type="button"
                        className="adm-iconbtn"
                        data-foco={`tirar:${item.key}`}
                        aria-label={`Remover a novidade ${index + 1}`}
                        onClick={() => remover(item.key)}
                      >
                        <I n="x" cls="sm" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {erro("items") ? (
              <div className="adm-field-foot">
                <span data-error="true">{erro("items")}</span>
              </div>
            ) : null}

            <button
              type="button"
              className="btn out"
              disabled={draft.items.length >= RELEASE_NOTE_ITEMS_MAX}
              onClick={() => patch({ items: [...draft.items, emptyItem()] })}
            >
              <I n="plus" cls="sm" />
              Acrescentar novidade
            </button>
          </section>
        </div>
      </AdminDialog>

      <AdminConfirmDialog
        open={descartando}
        tone="neutral"
        title="Fechar sem salvar?"
        description="O que você escreveu nesta versão não foi salvo e se perde ao fechar."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Fechar sem salvar"
        onConfirm={() => (setDescartando(false), onClose())}
        onClose={() => setDescartando(false)}
      />
    </>
  );
}

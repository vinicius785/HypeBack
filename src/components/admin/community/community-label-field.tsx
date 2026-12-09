import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  AdminEmptyState,
  AdminErrorState,
  AdminSkeleton,
  adminErrorMessage,
  computeEntityPickerPosition,
  type EntityPickerPosition,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import {
  useCommunityLabels,
  useCreateCommunityLabel,
  useDeleteCommunityLabel,
  useUpdateCommunityLabel,
} from "@/hooks/use-community-members";
import { COLOR_MISSING, ROUTE_MISSING } from "@/lib/admin/labels";
import { LABEL_COLORS, LABEL_COLOR_NAMES, labelColorStyle, type LabelColor } from "@/lib/admin/label-colors";
import { LABEL_NAME_MAX, type CommunityLabel } from "@/shared/services/community-members";
import { CommunityLabelChip } from "./community-label-chip";

/**
 * O campo de etiqueta do personagem: escolher, criar, renomear, recolorir e excluir — tudo dentro
 * do próprio seletor, por decisão do Vinicius.
 *
 * A versão anterior fazia o mesmo e ficou feia por um motivo que vale escrito: ela tinha SEIS
 * modos na mesma caixa de 300px (lista, criar, renomear, confirmar exclusão, cor, erro) e cada
 * linha carregava dois links de texto, "Renomear" e "Excluir". Escolher uma etiqueta é tarefa de
 * todo dia; administrar a lista é tarefa rara. A rara estava poluindo a comum.
 *
 * Esta versão tem DOIS modos, e só um deles é o normal:
 *
 * - **Escolher** (o que se abre): as etiquetas aparecem como os chips de verdade, coloridos, do
 *   jeito que vão sair no feed. Clicou, escolheu. Nenhum botão de texto à vista.
 * - **Editar** (um botão, no canto): os chips ganham um lápis; clicar num abre o editor dele ali
 *   embaixo — nome, cor e excluir, um de cada vez.
 *
 * Chip em vez de linha porque uma etiqueta É um chip: escolher deve mostrar o que se vai ter, não
 * o nome dela numa lista.
 */

type Edit = { kind: "none" } | { kind: "new" } | { kind: "one"; id: string };

interface Props {
  value: CommunityLabel | null;
  onChange: (label: CommunityLabel | null) => void;
  disabled?: boolean;
}

/**
 * Quantos personagens deixam de exibi-la. O número informa; nunca promete exatidão.
 *
 * "Chip" é palavra de quem constrói a tela: quem administra vê uma etiqueta, e é essa a palavra.
 */
function deleteWarning(count?: number): string {
  if (count === undefined) return "Os personagens com esta etiqueta deixam de exibi-la.";
  if (count === 0) return "Nenhum personagem usa esta etiqueta.";
  if (count === 1) return "1 personagem usa esta etiqueta e deixa de exibi-la.";
  return `${count} personagens usam esta etiqueta e deixam de exibi-la.`;
}

function labelError(err: unknown, fallback: string): string {
  const e = err as { code?: string; status?: number; message?: unknown } | null;
  const texto = typeof e?.message === "string" ? e.message : "";
  // O 400 de campo recusado vem primeiro: diz exatamente o que não funciona, e o administrador
  // precisa saber que a etiqueta em si funciona — só a cor é que ainda não.
  //
  // A frase do `forbidNonWhitelisted` ("property color should not exist"), não a palavra `color`
  // solta: a API também devolve 400 com "Cor inválida." NOMEANDO o campo, e aquele é outro caso —
  // ali a rota existe e só o valor é que não serve. Procurar `color` pegaria os dois e mandaria o
  // administrador esperar um deploy que já aconteceu.
  if (e?.status === 400 && /\bcolor\b/.test(texto) && /should not exist/i.test(texto)) return COLOR_MISSING;
  if (e?.code === "label_name_taken") return "Já existe uma etiqueta com esse nome.";
  // 404 com código é etiqueta que sumiu; 404 sem código é a rota que ainda não existe. Mandar
  // esperar um deploy por causa de uma etiqueta que um colega excluiu seria mentir.
  if (e?.code === "label_not_found") return "Esta etiqueta não existe mais. Alguém pode tê-la excluído.";
  if (e?.code === "label_only_persona") return "Só personagem pode ter etiqueta.";
  if (e?.status === 404) return ROUTE_MISSING;
  return adminErrorMessage(err, fallback);
}

/**
 * As seis cores como rádios de verdade: as setas do teclado andam entre elas e o leitor de tela
 * anuncia "Azul, 2 de 7". Só as amostras, sem o nome escrito ao lado — para escolher cor, a cor é
 * o rótulo; o nome vai no `aria-label`, para quem ouve a tela.
 */
function ColorChoice({
  value,
  onChange,
  disabled,
  name,
}: {
  value: LabelColor | null;
  onChange: (c: LabelColor | null) => void;
  disabled: boolean;
  name: string;
}) {
  return (
    <fieldset className="adm-com-lab-cores" disabled={disabled}>
      <legend>Cor</legend>
      <label className="adm-com-lab-cor" title="Sem cor">
        <input type="radio" name={name} checked={value === null} onChange={() => onChange(null)} aria-label="Sem cor" />
        <span className="adm-com-lab-amostra" data-sem-cor aria-hidden="true" />
      </label>
      {LABEL_COLORS.map((cor) => (
        <label key={cor} className="adm-com-lab-cor" title={LABEL_COLOR_NAMES[cor]}>
          <input
            type="radio"
            name={name}
            checked={value === cor}
            onChange={() => onChange(cor)}
            aria-label={LABEL_COLOR_NAMES[cor]}
          />
          <span className="adm-com-lab-amostra" style={labelColorStyle(cor)} aria-hidden="true" />
        </label>
      ))}
    </fieldset>
  );
}

export function CommunityLabelField({ value, onChange, disabled }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState<Edit>({ kind: "none" });
  const [draft, setDraft] = useState("");
  const [draftColor, setDraftColor] = useState<LabelColor | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<EntityPickerPosition | null>(null);
  /* Para ONDE o portal vai: o `.pv` que embrulha o backoffice, nunca o `body`. Todas as regras
     desta tela são escritas `.pv .adm-com-lab-…`, então um popover pendurado no `body` sai do
     alcance delas e aparece sem estilo nenhum — foi o que aconteceu na primeira tentativa. */
  const [casa, setCasa] = useState<HTMLElement | null>(null);

  /* O corpo do diálogo rola, e um popover `absolute` dentro de um container que rola é CORTADO por
     ele — foi o que apareceu na tela: a lista sumia por baixo do formulário. A saída é a mesma do
     seletor do kit: sair para um portal e posicionar com `fixed`, usando o cálculo que ele já
     exporta (alinha pela esquerda do gatilho, segura dentro da janela e vira para cima quando
     falta espaço embaixo). Escrever esse cálculo de novo aqui seria uma terceira versão do mesmo. */
  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    setPos(
      computeEntityPickerPosition(
        { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    setCasa(trigger.current?.closest<HTMLElement>(".pv") ?? document.body);
    place();
    // `true` na captura: o que rola é o corpo do diálogo, não a janela, e sem captura o evento dele
    // não chega aqui.
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  const labels = useCommunityLabels({ enabled: open });
  const create = useCreateCommunityLabel();
  const update = useUpdateCommunityLabel();
  const remove = useDeleteCommunityLabel();
  const busy = create.isPending || update.isPending || remove.isPending;

  const close = () => {
    setOpen(false);
    setEditing(false);
    setEdit({ kind: "none" });
    setConfirmDelete(false);
    setError(null);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      // Uma coisa de cada vez: primeiro fecha o editor aberto, depois a lista.
      if (edit.kind !== "none") {
        const id = edit.kind === "one" ? edit.id : undefined;
        setEdit({ kind: "none" });
        setConfirmDelete(false);
        setError(null);
        voltarFoco(id);
        return;
      }
      close();
    };
    const onDown = (event: MouseEvent) => {
      const alvo = event.target as Node;
      // O popover já não é filho do campo (está num portal), então os dois contam como "dentro".
      if (!root.current?.contains(alvo) && !pop.current?.contains(alvo)) close();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, edit.kind]);

  /* Fechar o editor desmonta o que estava com o foco, e ele cairia no `body`: a partir dali o Tab
     recomeça do topo da página, fora do diálogo. Devolvo o foco ao chip de onde o editor saiu. */
  const voltarFoco = (id?: string) => {
    requestAnimationFrame(() => {
      const alvo = id
        ? pop.current?.querySelector<HTMLElement>(`[data-etiqueta="${CSS.escape(id)}"]`)
        : pop.current?.querySelector<HTMLElement>(".adm-com-lab-nova, .adm-com-lab-escolha");
      (alvo ?? trigger.current)?.focus();
    });
  };

  const startNew = () => {
    setEdit({ kind: "new" });
    setDraft("");
    setDraftColor(null);
    setConfirmDelete(false);
    setError(null);
  };

  const startOne = (label: CommunityLabel) => {
    setEdit({ kind: "one", id: label.id });
    setDraft(label.name);
    setDraftColor((label.color ?? null) as LabelColor | null);
    setConfirmDelete(false);
    setError(null);
  };

  /**
   * O nome exato já está na lista que eu tenho em mãos. Não mando a requisição: ela seria recusada,
   * e hoje é recusada com 500 em vez de 409 — o administrador leria "Tente novamente" e tentaria
   * para sempre, porque o nome continua repetido.
   *
   * Comparação EXATA, só aparando espaço: nada de ignorar maiúscula ou acento. Eu não sei se o
   * servidor trata "Segurança" e "seguranca" como o mesmo nome, e barrar aqui um nome que ele
   * aceitaria seria eu inventar uma regra que não é minha. Igual é igual; o resto vai e ele decide.
   *
   * Isto não cobre a corrida entre dois administradores — para essa, só o servidor pode responder.
   */
  const nomeRepetido = (name: string, exceto?: string) =>
    (labels.data ?? []).some((l) => l.id !== exceto && l.name.trim() === name);

  const submitNew = async () => {
    const name = draft.trim();
    if (!name) return setError("Informe o nome da etiqueta.");
    if (nomeRepetido(name)) return setError("Já existe uma etiqueta com esse nome.");
    setError(null);
    try {
      const created = await create.mutateAsync({ name, color: draftColor });
      onChange(created);
      close();
    } catch (failure) {
      setError(labelError(failure, "Não foi possível criar a etiqueta. Tente novamente."));
    }
  };

  const submitOne = async (label: CommunityLabel) => {
    const name = draft.trim();
    if (!name) return setError("Informe o nome da etiqueta.");
    if (nomeRepetido(name, label.id)) return setError("Já existe uma etiqueta com esse nome.");
    const corAtual = (label.color ?? null) as LabelColor | null;
    // Nada mudou: não vale uma chamada ao servidor nem um estado de "salvando".
    if (name === label.name && draftColor === corAtual) {
      setEdit({ kind: "none" });
      return voltarFoco(label.id);
    }
    setError(null);
    try {
      const saved = await update.mutateAsync({ id: label.id, name, color: draftColor });
      if (value?.id === saved.id) onChange(saved);
      setEdit({ kind: "none" });
      voltarFoco(label.id);
    } catch (failure) {
      setError(labelError(failure, "Não foi possível salvar a etiqueta. Tente novamente."));
    }
  };

  const submitDelete = async (label: CommunityLabel) => {
    setError(null);
    try {
      await remove.mutateAsync(label.id);
      if (value?.id === label.id) onChange(null);
      setEdit({ kind: "none" });
      setConfirmDelete(false);
      // A etiqueta que tinha o foco deixou de existir: o foco vai para o primeiro chip que sobrou.
      voltarFoco();
    } catch (failure) {
      // Se duas pessoas excluem a mesma etiqueta, a segunda recebe 404: ela já não existe, que era
      // o que se queria. Some da lista em vez de insistir num Excluir sem o que excluir.
      if ((failure as { code?: string } | null)?.code === "label_not_found") {
        if (value?.id === label.id) onChange(null);
        setEdit({ kind: "none" });
        setConfirmDelete(false);
        void labels.refetch();
        return;
      }
      setError(labelError(failure, "Não foi possível excluir a etiqueta. Tente novamente."));
    }
  };

  const campo = (
    <input
      className="adm-input adm-com-lab-nome"
      value={draft}
      maxLength={LABEL_NAME_MAX}
      placeholder="Equipe"
      autoFocus
      readOnly={busy}
      onChange={(event) => setDraft(event.target.value)}
      aria-label="Nome da etiqueta"
    />
  );

  const emEdicao = edit.kind === "one" ? labels.data?.find((l) => l.id === edit.id) : undefined;

  return (
    <div className="adm-field adm-com-lab" ref={root}>
      <label htmlFor={id}>
        Etiqueta <span>opcional</span>
      </label>

      <button
        id={id}
        ref={trigger}
        type="button"
        className="adm-input adm-com-lab-btn"
        disabled={disabled}
        aria-haspopup="true"
        aria-expanded={open}
        data-empty={value ? undefined : true}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {value ? <span className="adm-com-lab-amostra" style={labelColorStyle(value.color)} aria-hidden="true" /> : null}
        <span>{value ? value.name : "Sem etiqueta"}</span>
        <I n="chev" cls="sm" />
      </button>

      {open && pos && casa
        ? createPortal(
        /* `data-adm-layer` é o que faz o diálogo NÃO tratar o Esc como "fechar tudo": ele escuta na
           window com captura e `stopImmediatePropagation`, e sai cedo quando existe uma camada
           aberta (use-modal-behavior.ts). Sem isto, Esc aqui dentro fecharia o cadastro inteiro e
           levaria junto nome, @, foto e descrição. */
        <div
          ref={pop}
          className="adm-com-lab-pop"
          data-adm-layer
          style={{
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxHeight,
            ...(pos.placement === "top" ? { bottom: pos.bottom } : { top: pos.top }),
          }}
        >
          {/* Sem repetir "Etiqueta": o rótulo do campo está logo acima, a um centímetro daqui.
              A linha existe pelo interruptor de modo, que precisa de um canto só dele. */}
          <div className="adm-com-lab-topo">
            {labels.data?.length ? (
              <button
                type="button"
                className="adm-com-lab-modo"
                aria-pressed={editing}
                onClick={() => {
                  setEditing((v) => !v);
                  setEdit({ kind: "none" });
                  setError(null);
                }}
              >
                {editing ? "Concluir" : "Editar"}
              </button>
            ) : null}
          </div>

          {/* As três peças do kit, não versões minhas: o seletor do kit (`admin-entity-picker`) usa
              exatamente estas no mesmo lugar. A do erro ainda esconde o "tentar de novo" em 403 e
              404, onde repetir não resolve — é a rota que não existe ou o acesso que falta. */}
          {labels.isLoading ? (
            <div className="adm-com-lab-load" aria-hidden="true">
              <AdminSkeleton height={28} width="42%" />
              <AdminSkeleton height={28} width="30%" />
            </div>
          ) : labels.error ? (
            <AdminErrorState
              compact
              error={labels.error}
              message={labelError(labels.error, "Não foi possível carregar as etiquetas.")}
              onRetry={() => void labels.refetch()}
              retrying={labels.isFetching}
            />
          ) : (
            <>
              <div className="adm-com-lab-chips">
                {/* "Sem etiqueta" é uma escolha como as outras, então é um chip como os outros. */}
                {editing ? null : (
                  <button
                    type="button"
                    className="adm-com-lab-escolha"
                    aria-pressed={!value}
                    onClick={() => {
                      onChange(null);
                      close();
                    }}
                  >
                    <span className="adm-com-chip">Sem etiqueta</span>
                  </button>
                )}

                {labels.data?.map((label) => (
                  <button
                    key={label.id}
                    type="button"
                    className="adm-com-lab-escolha"
                    data-etiqueta={label.id}
                    aria-pressed={editing ? edit.kind === "one" && edit.id === label.id : value?.id === label.id}
                    aria-label={editing ? `Editar ${label.name}` : undefined}
                    onClick={() => (editing ? startOne(label) : (onChange(label), close()))}
                  >
                    <CommunityLabelChip label={label} />
                    {editing ? <I n="chev" cls="sm" /> : null}
                  </button>
                ))}

                {editing || edit.kind === "new" ? null : (
                  <button type="button" className="adm-com-lab-escolha adm-com-lab-nova" onClick={startNew}>
                    <span className="adm-com-chip">
                      <I n="plus" cls="sm" />
                      Nova
                    </span>
                  </button>
                )}
              </div>

              {labels.data?.length === 0 && edit.kind !== "new" ? (
                <AdminEmptyState
                  compact
                  title="Nenhuma etiqueta ainda"
                  description="Crie a primeira em “Nova”."
                />
              ) : null}

              {edit.kind === "new" ? (
                <div className="adm-com-lab-form">
                  {campo}
                  <ColorChoice value={draftColor} onChange={setDraftColor} disabled={busy} name={`${id}-cor-nova`} />
                  <div className="adm-com-lab-acoes">
                    <button
                      type="button"
                      className="btn out adm-btn-sm"
                      disabled={busy}
                      onClick={() => {
                        setEdit({ kind: "none" });
                        voltarFoco();
                      }}
                    >
                      Cancelar
                    </button>
                    <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => void submitNew()}>
                      {create.isPending ? "Criando…" : "Criar"}
                    </button>
                  </div>
                </div>
              ) : null}

              {emEdicao ? (
                <div className="adm-com-lab-form">
                  {campo}
                  <ColorChoice
                    value={draftColor}
                    onChange={setDraftColor}
                    disabled={busy}
                    name={`${id}-cor-${emEdicao.id}`}
                  />
                  {confirmDelete ? (
                    <div className="adm-com-lab-del">
                      <p>{deleteWarning(emEdicao.personas_count)}</p>
                      <div className="adm-com-lab-acoes">
                        <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
                          Cancelar
                        </button>
                        {/* `dng`, não `out`: é o botão que apaga. Com os dois iguais, o irreversível
                            ficava com a mesma cara do seguro — o kit usa este tom no `tone="danger"`. */}
                        <button type="button" className="btn dng adm-btn-sm" disabled={busy} onClick={() => void submitDelete(emEdicao)}>
                          {remove.isPending ? "Excluindo…" : "Excluir"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="adm-com-lab-acoes">
                      <button type="button" className="adm-com-lab-excluir" disabled={busy} onClick={() => setConfirmDelete(true)}>
                        Excluir
                      </button>
                      <span style={{ flex: 1 }} />
                      <button
                        type="button"
                        className="btn out adm-btn-sm"
                        disabled={busy}
                        onClick={() => {
                          setEdit({ kind: "none" });
                          voltarFoco(emEdicao.id);
                        }}
                      >
                        Cancelar
                      </button>
                      <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => void submitOne(emEdicao)}>
                        {update.isPending ? "Salvando…" : "Salvar"}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}

          {error ? (
            <p className="adm-com-lab-err" role="alert">
              {error}
            </p>
          ) : null}
        </div>,
            casa,
          )
        : null}
    </div>
  );
}

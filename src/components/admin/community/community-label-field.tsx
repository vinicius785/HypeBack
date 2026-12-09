import { useEffect, useId, useRef, useState } from "react";

import { adminErrorMessage } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { ROUTE_MISSING } from "@/lib/admin/labels";
import {
  useCommunityLabels,
  useCreateCommunityLabel,
  useDeleteCommunityLabel,
  useRenameCommunityLabel,
} from "@/hooks/use-community-members";
import { LABEL_NAME_MAX, type CommunityLabel } from "@/shared/services/community-members";

function labelError(err: unknown, fallback: string): string {
  const e = err as { code?: string; status?: number } | null;
  // O código vem ANTES do 404 de propósito: 404 sem código é "o servidor não tem a rota", mas a
  // API também responde 404 com `label_not_found` quando a etiqueta sumiu — e mandar esperar um
  // deploy por causa de uma etiqueta que outra pessoa excluiu seria mentir.
  if (e?.code === "label_name_taken") return "Já existe uma etiqueta com esse nome.";
  if (e?.code === "label_not_found") return "Esta etiqueta não existe mais. Alguém pode tê-la excluído.";
  if (e?.code === "label_only_persona") return "Só personagem pode ter etiqueta.";
  if (e?.status === 404) return ROUTE_MISSING;
  return adminErrorMessage(err, fallback);
}

/**
 * Quantos personagens perdem o chip ao excluir. Sem o número (API antiga), diz a consequência sem
 * inventar quantidade — e nunca promete exatidão, porque alguém pode usar a etiqueta entre a lista
 * chegar e o clique.
 */
function deleteWarning(count: number | undefined): string {
  if (count === undefined) return "Os personagens que usam esta etiqueta deixam de mostrar o chip.";
  if (count === 0) return "Nenhum personagem usa esta etiqueta.";
  if (count === 1) return "1 personagem usa esta etiqueta. O chip dele some.";
  return `${count} personagens usam esta etiqueta. O chip deles some.`;
}

interface Props {
  value: CommunityLabel | null;
  onChange: (label: CommunityLabel | null) => void;
  disabled?: boolean;
}

type Mode = { kind: "idle" } | { kind: "new" } | { kind: "rename"; id: string } | { kind: "delete"; id: string };

/**
 * A etiqueta do personagem, ao lado do nome: é parte de quem a conta é, não um ajuste de depois.
 *
 * Tudo acontece aqui dentro — escolher, criar, renomear e excluir — porque foi onde o Vinicius
 * quis as etiquetas, e não existe outra tela que as gerencie. Por isso não é um `<select>`: um
 * seletor nativo escolhe um valor e nada mais.
 *
 * Nada abre um segundo diálogo por cima do cadastro: renomear e confirmar a exclusão acontecem na
 * própria linha da etiqueta. Diálogo sobre diálogo esconderia o cadastro que está sendo
 * preenchido e deixaria dois Esc disputando o mesmo teclado.
 *
 * A lista só é buscada com o cadastro aberto.
 */
export function CommunityLabelField({ value, onChange, disabled }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const labels = useCommunityLabels({ enabled: open });
  const create = useCreateCommunityLabel();
  const rename = useRenameCommunityLabel();
  const remove = useDeleteCommunityLabel();
  const busy = create.isPending || rename.isPending || remove.isPending;

  const close = () => {
    setOpen(false);
    setMode({ kind: "idle" });
    setError(null);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Esc fecha o que está aberto por último: primeiro o que se está escrevendo, depois a lista.
      event.stopPropagation();
      if (mode.kind !== "idle") {
        setMode({ kind: "idle" });
        setError(null);
      } else {
        close();
      }
    };
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) {
        setOpen(false);
        setMode({ kind: "idle" });
        setError(null);
      }
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, mode.kind]);

  const start = (next: Mode, text = "") => {
    setMode(next);
    setDraft(text);
    setError(null);
  };

  const submitNew = async () => {
    const name = draft.trim();
    if (!name) return setError("Informe o nome da etiqueta.");
    setError(null);
    try {
      const created = await create.mutateAsync(name);
      onChange(created);
      close();
    } catch (failure) {
      setError(labelError(failure, "Não foi possível criar a etiqueta. Tente novamente."));
    }
  };

  const submitRename = async (label: CommunityLabel) => {
    const name = draft.trim();
    if (!name) return setError("Informe o nome da etiqueta.");
    if (name === label.name) return setMode({ kind: "idle" });
    setError(null);
    try {
      const saved = await rename.mutateAsync({ id: label.id, name });
      if (value?.id === saved.id) onChange(saved);
      setMode({ kind: "idle" });
    } catch (failure) {
      setError(labelError(failure, "Não foi possível renomear a etiqueta. Tente novamente."));
    }
  };

  const submitDelete = async (label: CommunityLabel) => {
    setError(null);
    try {
      await remove.mutateAsync(label.id);
      if (value?.id === label.id) onChange(null);
      setMode({ kind: "idle" });
    } catch (failure) {
      // Se duas pessoas excluem a mesma etiqueta, a segunda recebe 404: ela já não existe, que
      // era o que se queria. Some da lista em vez de ficar oferecendo um Excluir que não tem o
      // que excluir — e, se era a escolhida, o campo volta a "Sem etiqueta".
      if ((failure as { code?: string } | null)?.code === "label_not_found") {
        if (value?.id === label.id) onChange(null);
        setMode({ kind: "idle" });
        void labels.refetch();
        return;
      }
      setError(labelError(failure, "Não foi possível excluir a etiqueta. Tente novamente."));
    }
  };

  const field = (
    <input
      className="adm-input"
      value={draft}
      maxLength={LABEL_NAME_MAX}
      placeholder="Equipe"
      autoFocus
      readOnly={busy}
      aria-invalid={error ? true : undefined}
      onChange={(event) => setDraft(event.target.value)}
    />
  );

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
        aria-expanded={open}
        aria-haspopup="true"
        data-empty={value ? undefined : true}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{value ? value.name : "Sem etiqueta"}</span>
        <I n="chev" cls="sm" />
      </button>

      {open ? (
        /* `data-adm-layer` é o que faz o diálogo NÃO tratar o Esc como "fechar tudo": ele escuta
           na window com captura e `stopImmediatePropagation`, e sai cedo quando existe uma camada
           aberta (use-modal-behavior.ts). Sem este atributo, Esc aqui dentro fecharia o cadastro
           inteiro e perderia nome, @, foto e descrição. */
        <div className="adm-com-lab-pop" data-adm-layer>
          {labels.isLoading ? (
            <p className="adm-com-lab-msg">Carregando…</p>
          ) : labels.error ? (
            <div className="adm-com-lab-msg" role="alert">
              <p>{labelError(labels.error, "Não foi possível carregar as etiquetas.")}</p>
              <button type="button" className="btn out adm-btn-sm" disabled={labels.isFetching} onClick={() => void labels.refetch()}>
                {labels.isFetching ? "Tentando…" : "Tentar de novo"}
              </button>
            </div>
          ) : (
            <ul className="adm-com-lab-list">
              <li>
                <button
                  type="button"
                  className="adm-com-lab-pick"
                  onClick={() => {
                    onChange(null);
                    close();
                  }}
                >
                  <span>Sem etiqueta</span>
                  {value ? null : <I n="check" cls="sm" />}
                </button>
              </li>

              {labels.data?.map((label) => (
                <li key={label.id}>
                  {mode.kind === "rename" && mode.id === label.id ? (
                    <div className="adm-com-lab-edit">
                      {field}
                      <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => void submitRename(label)}>
                        {rename.isPending ? "Salvando…" : "Salvar"}
                      </button>
                    </div>
                  ) : mode.kind === "delete" && mode.id === label.id ? (
                    <div className="adm-com-lab-del">
                      <p>{deleteWarning(label.personas_count)}</p>
                      <div className="adm-com-lab-row">
                        <button type="button" className="btn adm-btn-sm adm-btn-danger-out" disabled={busy} onClick={() => void submitDelete(label)}>
                          {remove.isPending ? "Excluindo…" : "Excluir"}
                        </button>
                        <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => setMode({ kind: "idle" })}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="adm-com-lab-row">
                      <button
                        type="button"
                        className="adm-com-lab-pick"
                        onClick={() => {
                          onChange(label);
                          close();
                        }}
                      >
                        <span>{label.name}</span>
                        {value?.id === label.id ? <I n="check" cls="sm" /> : null}
                      </button>
                      <button type="button" className="adm-com-lab-act" onClick={() => start({ kind: "rename", id: label.id }, label.name)}>
                        Renomear
                      </button>
                      <button type="button" className="adm-com-lab-act" onClick={() => start({ kind: "delete", id: label.id })}>
                        Excluir
                      </button>
                    </div>
                  )}
                </li>
              ))}

              {labels.data?.length === 0 ? <li className="adm-com-lab-msg">Nenhuma etiqueta ainda.</li> : null}

              <li>
                {mode.kind === "new" ? (
                  <div className="adm-com-lab-edit">
                    {field}
                    <button type="button" className="btn out adm-btn-sm" disabled={busy} onClick={() => void submitNew()}>
                      {create.isPending ? "Criando…" : "Criar"}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="adm-com-lab-new" onClick={() => start({ kind: "new" })}>
                    <I n="plus" cls="sm" />
                    Nova etiqueta
                  </button>
                )}
              </li>
            </ul>
          )}

          {error ? (
            <p className="adm-com-lab-err" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

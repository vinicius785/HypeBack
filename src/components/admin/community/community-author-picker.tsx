import { useEffect, useMemo, useRef, useState } from "react";

import { AdminAvatar, AdminErrorState, AdminListSkeleton } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useCommunityMembers } from "@/hooks/use-community-members";
import type { CommunityLabel, CommunityMember } from "@/shared/services/community-members";
import { CommunityLabelChip } from "./community-label-chip";

/**
 * De quem sai a publicação. Só contas com selo entram: a API recusa quem não tem
 * (`author_not_official`), então mostrar o resto seria oferecer uma escolha que dá erro.
 *
 * Fonte: `filter: "verified"` da equipe da comunidade — a mesma lista da aba "Contas oficiais".
 * Personagem nasce verificado, então ele já aparece aqui sem nada a mais.
 *
 * Por que não o `CreatorPicker` desta mesma pasta: ele é de MARCAR VÁRIOS criadores do catálogo
 * (`/admin/creators`) para entrarem num grupo. Aqui é escolha de UM, de uma lista curta e de outra
 * rota. Só o nome se parece.
 */
export interface AuthorOption {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  isPersona: boolean;
  /** A etiqueta do personagem — "Segurança", "Suporte" —, que é a FUNÇÃO dele. Nula para quem não tem. */
  label: CommunityLabel | null;
}

/**
 * O único lugar que converte um membro em conta escolhível. Era montado à mão aqui e de novo no
 * composer, e ao somar a etiqueta um dos dois ficou para trás — o compilador pegou, mas da próxima
 * vez pode ser um campo opcional, que ele não pega.
 */
export function toAuthorOption(member: CommunityMember): AuthorOption {
  return {
    id: member.id,
    name: member.name,
    username: member.username,
    avatarUrl: member.avatar_url,
    isPersona: member.is_persona === true,
    label: member.label ?? null,
  };
}

/**
 * Quem assina a publicação, como um rosto e não como um campo.
 *
 * Por que não o `AdminEntityPicker`, que é o seletor do projeto: ele desenha uma pílula com
 * "Rótulo: Valor" e não tem como trocar o gatilho nem pôr uma ação no rodapé da lista. Aqui o
 * gatilho É a foto — um círculo traçado enquanto ninguém escolheu, o rosto escolhido depois — e a
 * lista termina com "Novo personagem". Escolher de quem a plataforma fala é escolher uma CARA, e
 * uma lista de nomes não mostra cara. O resto segue o kit: `AdminAvatar` para as fotos,
 * `AdminListSkeleton` para o carregando e `AdminErrorState` para a falha.
 */
export function CommunityAuthorPicker({
  value,
  onChange,
  onCreate,
  disabled,
  limit = 20,
}: {
  value: AuthorOption | null;
  onChange: (next: AuthorOption) => void;
  /** Abre o cadastro de personagem. Sem isto, a lista não oferece criar. */
  onCreate?: () => void;
  disabled?: boolean;
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // A consulta só existe com a lista aberta: o feed não vai buscar contas oficiais a cada carga.
  const members = useCommunityMembers({ filter: "verified" }, { enabled: open });
  const options = useMemo<AuthorOption[]>(
    () => (members.data?.pages ?? []).flatMap((page) => page.items).slice(0, limit).map(toAuthorOption),
    [members.data, limit],
  );

  /**
   * Duas seções, a pedido do Vinicius: quem é gente de verdade e quem é personagem. A lista é
   * curta, mas são duas decisões diferentes — falar como a plataforma ou falar como um papel que a
   * plataforma criou — e misturadas elas só se distinguiam por um "· Personagem" no fim da linha.
   *
   * Uma seção vazia não aparece: título sem nada embaixo é pior que título nenhum. Com só uma
   * delas preenchida, o título dela ainda aparece, porque é ele que diz o que aquilo é.
   */
  const secoes = useMemo(
    () =>
      [
        { chave: "oficiais", titulo: "Contas oficiais", itens: options.filter((o) => !o.isPersona) },
        { chave: "personagens", titulo: "Personagens", itens: options.filter((o) => o.isPersona) },
      ].filter((s) => s.itens.length > 0),
    [options],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    // Fechar ao clicar fora: `mousedown` e não `click`, senão o clique que abriu já fecharia.
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const choose = (option: AuthorOption) => {
    onChange(option);
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div className="adm-com-who" ref={root}>
      <button
        type="button"
        ref={trigger}
        className="adm-com-who-btn"
        data-chosen={value ? "true" : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        // Sem escolha o botão não tem texto nenhum, só o traçado: o nome acessível é tudo o que
        // quem usa leitor de tela recebe, então ele diz o estado, não só a ação.
        aria-label={value ? `Enviando como ${value.name}. Trocar de conta` : "Escolher de qual conta oficial a publicação sai"}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {value ? <AdminAvatar name={value.name} photo={value.avatarUrl} size={44} /> : <I n="plus" cls="sm" />}
      </button>

      {open ? (
        <div className="adm-com-who-pop" role="dialog" aria-label="Contas oficiais">
          <p className="adm-com-who-h">Enviando como</p>

          {members.isLoading ? (
            <AdminListSkeleton variant="rows" rows={3} ariaLabel="Carregando contas oficiais…" />
          ) : members.isError ? (
            <AdminErrorState
              compact
              title="Não foi possível carregar as contas"
              onRetry={() => void members.refetch()}
              retrying={members.isFetching}
            />
          ) : options.length === 0 ? (
            <p className="adm-com-who-empty">
              Nenhuma conta oficial ainda. Crie um personagem, ou dê o selo a alguém na aba Equipe.
            </p>
          ) : (
            /* `listbox` → `group` → `option` é o encadeamento que o ARIA pede para lista com
             * seções: o leitor de tela anuncia "Personagens, 2 itens" ao entrar em cada uma.
             * Um `<ul>` aninhado dentro de outro brigaria com a semântica de lista. */
            <div className="adm-com-who-list" role="listbox" aria-label="Enviando como">
              {secoes.map((secao) => (
                <div key={secao.chave} className="adm-com-who-sec" role="group" aria-label={secao.titulo}>
                  <p className="adm-com-who-sh">{secao.titulo}</p>
                  {secao.itens.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={value?.id === option.id}
                      className="adm-com-who-opt"
                      onClick={() => choose(option)}
                    >
                      <AdminAvatar name={option.name} photo={option.avatarUrl} size={36} />
                      <span className="adm-com-who-txt">
                        <span className="adm-com-who-nome">
                          <b>{option.name}</b>
                          {/* A etiqueta é a função do personagem, e é por ela que se escolhe de
                              qual conta falar — "Segurança" fala de senha, "Suporte" responde
                              dúvida. Sem ela a lista é um monte de nome e foto, e só quem já
                              decorou sabe quem é quem. Não é o "· Personagem" que saiu daqui:
                              aquilo repetia o título da seção; esta diz o que a seção não diz. */}
                          {option.label ? <CommunityLabelChip label={option.label} /> : null}
                        </span>
                        <small>{option.username ? `@${option.username}` : "sem @"}</small>
                      </span>
                      {value?.id === option.id ? <I n="check" cls="sm" /> : null}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {onCreate ? (
            <button
              type="button"
              className="adm-com-who-new"
              onClick={() => {
                setOpen(false);
                onCreate();
              }}
            >
              <I n="plus" cls="sm" />
              Novo personagem
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

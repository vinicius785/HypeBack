import { ROUTE_MISSING } from "@/lib/admin/labels";
import { CommunityLabelChip } from "./community-label-chip";
import { CommunityLabelField } from "./community-label-field";
import { useId, useState } from "react";

import { AdminAvatar, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { PvOverlay } from "@/components/groups/pv-group";
import { I } from "@/components/prototype/ui";
import { useCreatePersona, useUpdatePersona } from "@/hooks/use-community-members";
import {
  PERSONA_NAME_MAX,
  PERSONA_USERNAME_MAX,
  PERSONA_USERNAME_RE,
  type CommunityLabel,
  type CommunityMember,
  type UpdatePersonaInput,
} from "@/shared/services/community-members";

import { MediaUploadField } from "./content/media-upload-field";

import "@/styles/admin-community.css";

/** Erros de domínio da criação e da edição, em português; o resto segue o texto do servidor. */
export function personaError(err: unknown, fallback: string): string {
  // O `code` vem ANTES do status: a edição trouxe dois 404 que são de domínio, não de rota
  // ausente, e tratá-los pelo número diria à pessoa que a API não subiu quando ela subiu.
  switch ((err as { code?: string } | null)?.code) {
    case "username_taken":
      return "Este @usuário já está em uso. Escolha outro.";
    case "persona_not_found":
      return "Este personagem não existe mais. Atualize a lista.";
    case "label_not_found":
      return "Esta etiqueta não existe mais. Escolha outra.";
    case "not_a_persona":
      return "Esta conta não é um personagem.";
  }
  // 404 SEM `code` é o servidor não ter a rota. Mandar tentar de novo seria mentira: tentar de
  // novo não pode dar certo enquanto a API não subir com ela.
  if ((err as { status?: number } | null)?.status === 404) return ROUTE_MISSING;
  return adminErrorMessage(err, fallback);
}

/**
 * Deixa o @ do jeito que o servidor aceita enquanto a pessoa digita: tudo minúsculo e sem o que
 * não é letra, número, ponto, traço ou sublinhado. Corrigir na hora é melhor do que deixar digitar
 * e acusar erro depois — e o `@` que a pessoa digitar por hábito some sozinho.
 */
export function cleanUsername(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, PERSONA_USERNAME_MAX);
}

/**
 * Criar um "personagem": uma conta que existe para a plataforma publicar, não a conta de uma
 * pessoa. Nasce com selo de conta oficial — não há o que marcar aqui, o servidor grava sempre —
 * e por isso aparece na aba "Contas oficiais" e no menu de autor assim que é criada.
 *
 * Fica fora das contagens de criadores no painel: ele não é criador, e somá-lo inflaria a base.
 */
export function PersonaDialog({
  persona,
  onClose,
  onCreated,
}: {
  /** Sem isto, cria. Com isto, edita este personagem — o mesmo jeito da aula e da inspiração. */
  persona?: CommunityMember;
  onClose: () => void;
  /** Recebe o personagem recém-criado. Quem abriu daqui costuma querer publicar como ele na hora. */
  onCreated?: (member: CommunityMember) => void;
}) {
  const create = useCreatePersona();
  const update = useUpdatePersona();
  const editing = !!persona;
  const ids = useId();
  const nameId = `${ids}-name`;
  const userId = `${ids}-user`;
  const descId = `${ids}-desc`;
  const titleId = `${ids}-title`;

  const [name, setName] = useState(persona?.name ?? "");
  const [username, setUsername] = useState(persona?.username ?? "");
  const [photoUrl, setPhotoUrl] = useState(persona?.avatar_url ?? "");
  const [description, setDescription] = useState("");
  const [label, setLabel] = useState<CommunityLabel | null>(persona?.label ?? null);
  const [uploading, setUploading] = useState(false);
  const [touched, setTouched] = useState(false);

  const nameBad = name.trim().length < 1 || name.length > PERSONA_NAME_MAX;
  // O `cleanUsername` já garante o formato enquanto digita; o que sobra é o campo vazio.
  const userBad = username.length < 1 || !PERSONA_USERNAME_RE.test(username);

  /**
   * Só o que mudou. As outras telas do Admin mandam o corpo inteiro no update, mas aqui não dá: um
   * corpo completo levaria `null` nos campos vazios, e a rota recusa `null` em nome, @, foto e
   * descrição — foto e descrição se trocam, não se apagam.
   *
   * A foto compara com `|| null` dos dois lados porque o estado guarda "" e o servidor guarda null.
   */
  const changes: UpdatePersonaInput = {};
  if (persona) {
    if (name.trim() !== persona.name) changes.name = name.trim();
    if (username !== (persona.username ?? "")) changes.username = username;
    if ((photoUrl || null) !== (persona.avatar_url ?? null) && photoUrl) changes.photoUrl = photoUrl;
    if ((label?.id ?? null) !== (persona.label?.id ?? null)) changes.labelId = label?.id ?? null;
  }
  const nothingChanged = editing && Object.keys(changes).length === 0;
  /**
   * O aviso de que a URL muda só vale com um @ escrito. Com o campo apagado, `changes.username`
   * também é diferente de `undefined` — e aí a pessoa leria um aviso sobre links enquanto o
   * problema de verdade (campo vazio) ainda nem apareceu.
   */
  const userWarn = changes.username !== undefined && username !== "";

  /**
   * **A casca não pergunta nada.** `dirty` no `PvOverlay` só faz o clique no fundo **não fazer
   * nada** (`pv-group.tsx:208`); o Esc fecha e descarta de qualquer jeito (`pv-group.tsx:190`).
   * Não existe diálogo de "descartar" em lugar nenhum deste caminho — então `dirty` protege
   * contra o clique distraído fora, e só contra ele.
   *
   * A aula e a inspiração põem `true` fixo na edição, porque não sabem o que mudou. Aqui sabe:
   * sem nenhuma mudança, clicar fora fecha; com mudança pendente, clicar fora não responde.
   * Os únicos campos da edição são nome, @, foto e etiqueta, e os quatro estão em `changes`.
   *
   * Na criação a etiqueta conta: quem só escolheu (ou criou) uma e clica fora perderia isso.
   */
  const dirty = editing
    ? !nothingChanged
    : name.trim() !== "" || username !== "" || !!photoUrl || description.trim() !== "" || !!label;

  const submit = async () => {
    setTouched(true);
    if (nameBad || userBad || create.isPending || update.isPending || uploading) return;
    try {
      if (persona) {
        // O botão fica desabilitado sem mudança, então aqui nunca chega corpo vazio (`empty_update`).
        if (nothingChanged) return;
        await update.mutateAsync({ id: persona.id, body: changes });
        adminToast.success("Personagem salvo.");
        onClose();
        return;
      }
      const created = await create.mutateAsync({
        name: name.trim(),
        username,
        photoUrl: photoUrl || null,
        description: description.trim() || null,
        labelId: label?.id ?? null,
      });
      // Frase curta, como "Aula criada." e "Inspiração criada." — e sem supor o gênero do personagem.
      adminToast.success("Personagem criado.");
      onCreated?.(created);
      onClose();
    } catch (failure) {
      adminToast.error(
        personaError(
          failure,
          editing
            ? "Não foi possível salvar o personagem. Tente novamente."
            : "Não foi possível criar o personagem. Tente novamente.",
        ),
      );
    }
  };

  const busy = create.isPending || update.isPending;

  return (
    /* Mesma casca dos outros diálogos de criação que mostram prévia (grupo, pop-up, notificação,
       item, desafio): `ntw` dá o corpo em duas colunas, formulário e painel de 320px. Usa o mesmo
       `useModalBehavior` da AdminDialog, então o `[data-adm-layer]` que protege o Esc do popover
       de etiqueta continua valendo. */
    <PvOverlay onClose={onClose} busy={busy} dirty={dirty} className="wide lvfm ntw adm-persona-dlg" labelledBy={titleId}>
      <div className="sh-h cm-h">
        <div>
          <small>Comunidade</small>
          <h2 id={titleId}>{persona ? "Editar personagem" : "Novo personagem"}</h2>
        </div>
        <button type="button" className="round" onClick={onClose} disabled={busy} aria-label="Fechar">
          <I n="x" cls="sm" />
        </button>
      </div>

      <div className="ntw-w">
        <div className="ntw-m">
          <div className="lvf-bd">
            {/* Foto à esquerda; nome, etiqueta e @ ao lado dela. Empilhar tudo deixava o diálogo
                alto à toa: a foto é quadrada e baixa, e sozinha numa linha desperdiçava a altura
                que os campos precisavam. */}
            <div className="adm-persona-top">
              <MediaUploadField
                label="Foto"
                kind="image"
                ratio="1 / 1"
                pickOnClick
                /* Em edição a foto só se troca: a rota recusa foto vazia, então um "Remover" tiraria
                   a imagem da tela e não do servidor. */
                noRemove={editing}
                value={photoUrl}
                onChange={setPhotoUrl}
                hint={photoUrl ? "Clique para trocar." : "Clique para escolher."}
                disabled={busy}
                onBusyChange={setUploading}
              />

              <div className="adm-persona-id">
                {/* Nome e etiqueta lado a lado, como ele pediu. */}
                <div className="adm-persona-nm">
                  <div className="adm-field">
                    <label htmlFor={nameId}>Nome</label>
                    <input
                      id={nameId}
                      className="adm-input"
                      value={name}
                      maxLength={PERSONA_NAME_MAX}
                      placeholder="Como aparece nas publicações"
                      aria-invalid={touched && nameBad ? true : undefined}
                      data-adm-autofocus
                      readOnly={busy}
                      onChange={(event) => setName(event.target.value)}
                    />
                    {touched && nameBad ? <small className="adm-media-err">Informe o nome.</small> : null}
                  </div>

                  <CommunityLabelField value={label} onChange={setLabel} disabled={busy} />
                </div>

                <div className="adm-field">
                  <label htmlFor={userId}>@usuário</label>
                  <input
                    id={userId}
                    className="adm-input"
                    value={username}
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="equipe.hype"
                    aria-invalid={touched && userBad ? true : undefined}
                    // Só aponta para o que existe na tela neste instante: um `aria-describedby`
                    // para um id que sumiu não é lido, e quem usa leitor de tela fica sem a dica
                    // e sem o erro.
                    aria-describedby={[touched && userBad ? `${userId}-err` : `${userId}-hint`, userWarn ? `${userId}-warn` : null]
                      .filter(Boolean)
                      .join(" ")}
                    readOnly={busy}
                    onChange={(event) => setUsername(cleanUsername(event.target.value))}
                  />
                  {touched && userBad ? (
                    <small id={`${userId}-err`} role="alert" className="adm-media-err">
                      Informe o @usuário.
                    </small>
                  ) : (
                    <small id={`${userId}-hint`}>Minúsculas, números, ponto, traço e sublinhado. Precisa ser único.</small>
                  )}
                  {/* Aviso, não bloqueio: trocar o @ muda a URL pública `/u/:username`, então
                      qualquer link já divulgado deste personagem para de funcionar. Fica ABAIXO da
                      dica de formato, não no lugar dela: a dica explica por que o campo corrige o
                      que se digita, e some-la justo na hora de trocar o @ tira a explicação de quem
                      mais precisa dela. `data-severity` é como o resto do Admin marca aviso em
                      texto pequeno (`admin-health.css:31`, `admin-dashboard.css:161`). */}
                  {userWarn ? (
                    <small id={`${userId}-warn`} data-severity="warning">
                      O endereço do perfil muda junto: links já divulgados com o @ antigo param de funcionar.
                    </small>
                  ) : null}
                </div>
              </div>
            </div>

            {/* A descrição fica de fora da edição: a listagem de membros não devolve o texto já
                gravado, e um campo vazio diria que o personagem não tem descrição nenhuma. Em vez
                de mostrar dado que não é, a tela diz o que está acontecendo — e o que está salvo
                continua salvo, porque o campo não vai no corpo. */}
            {editing ? (
              /* Classe própria, e não a nota da prévia (`adm-persona-pv-note`, 12px) nem um
                 `.adm-field` só para herdar o tamanho: este é texto de apoio da coluna dos campos,
                 com os mesmos valores dela, mas não é campo — não tem rótulo nem controle, e um
                 `.adm-field` vazio seria o único do projeto. */
              <small className="adm-persona-note">
                A descrição não é editada aqui por enquanto. A que estiver salva continua como está.
              </small>
            ) : (
              <div className="adm-field">
                <label htmlFor={descId}>
                  Descrição <span>opcional</span>
                </label>
                <textarea
                  id={descId}
                  className="adm-input"
                  value={description}
                  rows={3}
                  placeholder="Uma linha sobre quem é este personagem."
                  readOnly={busy}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            )}
          </div>

          {/* A prévia desenha o autor com as MESMAS classes do feed (`adm-com-meta`, `adm-com-chip`),
              não uma maquete parecida: se o chip mudar lá, muda aqui. É o que o "Criar grupo" faz ao
              passar o próprio cartão do app.
              Nada é inventado: sem nome, mostra o mesmo que a tela mostraria; a inicial da foto é a
              que o AdminAvatar já desenha; e não há publicação de mentira embaixo, porque o
              personagem ainda não publicou nada. */}
          <aside className="ntw-pv" aria-label="Prévia do personagem">
            <small className="ntw-pl">Como aparece no app</small>
            <div className="adm-persona-pv">
              <AdminAvatar name={name.trim() || "?"} photo={photoUrl} size={44} />
              <div className="adm-com-body">
                <p className="adm-com-meta">
                  <b>{name.trim() || <span className="adm-persona-pv-wait">Nome do personagem</span>}</b>
                  <span className="adm-com-chip">Personagem</span>
                  {label ? <CommunityLabelChip label={label} /> : null}
                </p>
                <p className="adm-persona-pv-at">
                  {username ? `@${username}` : <span className="adm-persona-pv-wait">@usuário</span>}
                </p>
                {description.trim() ? <p className="adm-persona-pv-d">{description.trim()}</p> : null}
              </div>
            </div>
            <small className="adm-persona-pv-note">
              {persona
                ? "Conta da plataforma: o selo de conta oficial não sai, e trocar o @usuário muda o endereço do perfil."
                : "Conta da plataforma: nasce com selo de conta oficial, que aparece depois de criada."}
            </small>
          </aside>
        </div>
      </div>

      <div className="cm-f">
        <button type="button" className="btn out" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
        <span style={{ flex: 1 }} />
        {/* Sem mudança nenhuma não há o que salvar: o corpo vazio volta como `empty_update`, e um
            aviso de "salvo" sem ter mandado nada seria mentira. */}
        <button
          type="button"
          className="btn"
          disabled={busy || uploading || nothingChanged}
          // Mesmo princípio do interruptor travado da Equipe (`community-team.tsx`): o motivo entra
          // no NOME acessível, porque botão desabilitado não recebe foco e o balão não chega a quem
          // usa toque nem leitor de tela. Sem isso o botão fica apagado por um motivo que ninguém
          // consegue deduzir — é a primeira vez no Admin que o botão principal trava por conteúdo,
          // e não por estar gravando.
          aria-label={nothingChanged ? "Salvar alterações — nada foi alterado ainda" : undefined}
          title={nothingChanged ? "Nada foi alterado ainda." : undefined}
          onClick={() => void submit()}
        >
          <I n="check" cls="sm" />
          {busy ? (persona ? "Salvando…" : "Criando…") : persona ? "Salvar alterações" : "Criar personagem"}
        </button>
      </div>
    </PvOverlay>
  );
}

import { ROUTE_MISSING } from "@/lib/admin/labels";
import { CommunityLabelChip } from "./community-label-chip";
import { CommunityLabelField } from "./community-label-field";
import { useId, useState } from "react";

import { AdminAvatar, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { PvOverlay } from "@/components/groups/pv-group";
import { I } from "@/components/prototype/ui";
import { useCreatePersona } from "@/hooks/use-community-members";
import {
  PERSONA_NAME_MAX,
  PERSONA_USERNAME_MAX,
  PERSONA_USERNAME_RE,
  type CommunityLabel,
  type CommunityMember,
} from "@/shared/services/community-members";

import { MediaUploadField } from "./content/media-upload-field";

import "@/styles/admin-community.css";

/** Erros de domínio da criação, em português; o resto segue o texto do servidor. */
export function personaError(err: unknown, fallback: string): string {
  // 404 aqui não é "não achei o personagem" — é o servidor não ter a rota. Mandar tentar de novo
  // seria mentira: tentar de novo não pode dar certo enquanto a API não subir com ela.
  if ((err as { status?: number } | null)?.status === 404) return ROUTE_MISSING;
  switch ((err as { code?: string } | null)?.code) {
    case "username_taken":
      return "Este @usuário já está em uso. Escolha outro.";
    default:
      return adminErrorMessage(err, fallback);
  }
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
  onClose,
  onCreated,
}: {
  onClose: () => void;
  /** Recebe o personagem recém-criado. Quem abriu daqui costuma querer publicar como ele na hora. */
  onCreated?: (member: CommunityMember) => void;
}) {
  const create = useCreatePersona();
  const ids = useId();
  const nameId = `${ids}-name`;
  const userId = `${ids}-user`;
  const descId = `${ids}-desc`;
  const titleId = `${ids}-title`;

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [description, setDescription] = useState("");
  const [label, setLabel] = useState<CommunityLabel | null>(null);
  const [uploading, setUploading] = useState(false);
  const [touched, setTouched] = useState(false);

  const nameBad = name.trim().length < 1 || name.length > PERSONA_NAME_MAX;
  // O `cleanUsername` já garante o formato enquanto digita; o que sobra é o campo vazio.
  const userBad = username.length < 1 || !PERSONA_USERNAME_RE.test(username);
  // A etiqueta conta: quem só escolheu (ou criou) uma e clica fora perderia isso sem aviso.
  const dirty = name.trim() !== "" || username !== "" || !!photoUrl || description.trim() !== "" || !!label;

  const submit = async () => {
    setTouched(true);
    if (nameBad || userBad || create.isPending || uploading) return;
    try {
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
      adminToast.error(personaError(failure, "Não foi possível criar o personagem. Tente novamente."));
    }
  };

  const busy = create.isPending;

  return (
    /* Mesma casca dos outros diálogos de criação que mostram prévia (grupo, pop-up, notificação,
       item, desafio): `ntw` dá o corpo em duas colunas, formulário e painel de 320px. Usa o mesmo
       `useModalBehavior` da AdminDialog, então o `[data-adm-layer]` que protege o Esc do popover
       de etiqueta continua valendo. */
    <PvOverlay onClose={onClose} busy={busy} dirty={dirty} className="wide lvfm ntw adm-persona-dlg" labelledBy={titleId}>
      <div className="sh-h cm-h">
        <div>
          <small>Comunidade</small>
          <h2 id={titleId}>Novo personagem</h2>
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
                    aria-describedby={`${userId}-hint`}
                    readOnly={busy}
                    onChange={(event) => setUsername(cleanUsername(event.target.value))}
                  />
                  {touched && userBad ? (
                    <small className="adm-media-err">Informe o @usuário.</small>
                  ) : (
                    <small id={`${userId}-hint`}>Minúsculas, números, ponto, traço e sublinhado. Precisa ser único.</small>
                  )}
                </div>
              </div>
            </div>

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
              Conta da plataforma: nasce com selo de conta oficial, que aparece depois de criada.
            </small>
          </aside>
        </div>
      </div>

      <div className="cm-f">
        <button type="button" className="btn out" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" disabled={busy || uploading} onClick={() => void submit()}>
          <I n="check" cls="sm" />
          {busy ? "Criando…" : "Criar personagem"}
        </button>
      </div>
    </PvOverlay>
  );
}

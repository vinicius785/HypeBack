import { useState } from "react";

import { AdminDialog, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { usePlaylistMutations } from "@/hooks/admin/use-admin-community-playlists";
import { PLAYLIST_DESCRIPTION_MAX, PLAYLIST_TITLE_MAX, type CommunityPlaylist } from "@/shared/community-content.types";

import { MediaUploadField } from "./media-upload-field";

/**
 * Nova playlist ou edição (com `playlist`).
 *
 * A capa é 16:9, como a da aula: no app a playlist aparece na mesma fileira deitada. Sem campo de orientação —
 * a Comunidade não guarda nenhum, e quem decide o enquadramento é a caixa, não um campo.
 *
 * A descrição segue a aula: corta em `PLAYLIST_DESCRIPTION_MAX` e não mostra contador. Contador, nesta casa, é de
 * texto obrigatório ou que vai para auditoria.
 */
export function PlaylistDialog({ playlist, onClose }: { playlist?: CommunityPlaylist; onClose: () => void }) {
  const { create, update } = usePlaylistMutations();
  const pending = create.isPending || update.isPending;
  const [title, setTitle] = useState(playlist?.title ?? "");
  const [description, setDescription] = useState(playlist?.description ?? "");
  const [coverUrl, setCoverUrl] = useState(playlist?.cover_url ?? "");
  const [uploading, setUploading] = useState(false);
  const [touched, setTouched] = useState(false);

  const titleBad = title.trim().length < 1 || title.length > PLAYLIST_TITLE_MAX;
  const dirty = playlist ? true : title.trim() !== "" || coverUrl !== "";

  const submit = async () => {
    setTouched(true);
    if (titleBad || pending || uploading) return;
    const body = {
      title: title.trim(),
      description: description.trim() || null,
      cover_url: coverUrl || null,
    };
    try {
      if (playlist) await update.mutateAsync({ id: playlist.id, body });
      else await create.mutateAsync(body);
      adminToast.success(playlist ? "Playlist salva." : "Playlist criada.");
      onClose();
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível salvar a playlist."));
    }
  };

  return (
    <AdminDialog
      open
      size="lg"
      title={playlist ? "Editar playlist" : "Nova playlist"}
      description="Trilha de aulas na aba Conteúdos do app. A mesma aula pode estar em mais de uma playlist."
      busy={pending}
      dirty={dirty}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={pending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={pending || uploading} onClick={() => void submit()}>
            {pending ? "Salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <div className="adm-insp adm-lsn">
        <div className="adm-plist-cover">
          <MediaUploadField
            label="Capa"
            kind="image"
            value={coverUrl}
            onChange={setCoverUrl}
            ratio="16 / 9"
            hint="Aparece na fileira do app. Deitada, como a capa da aula."
            disabled={pending}
            onBusyChange={setUploading}
          />
        </div>

        <div className="adm-insp-form">
          <div className="adm-field">
            <label htmlFor="playlist-title">Título</label>
            <input
              id="playlist-title"
              className="adm-input"
              value={title}
              maxLength={PLAYLIST_TITLE_MAX}
              aria-invalid={touched && titleBad ? true : undefined}
              data-adm-autofocus
              onChange={(event) => setTitle(event.target.value)}
            />
            {touched && titleBad ? <small className="adm-media-err">Informe o título.</small> : null}
          </div>

          <div className="adm-field">
            <label htmlFor="playlist-description">
              Descrição <span>opcional</span>
            </label>
            <textarea
              id="playlist-description"
              className="adm-input"
              rows={4}
              value={description}
              maxLength={PLAYLIST_DESCRIPTION_MAX}
              onChange={(event) => setDescription(event.target.value)}
            />
            <small>No app, o cartão mostra uma ou duas linhas.</small>
          </div>
        </div>
      </div>
    </AdminDialog>
  );
}

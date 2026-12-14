import { useState, type ReactNode } from "react";

import {
  AdminActionMenu,
  AdminConfirmDialog,
  AdminInfoPopover,
  AdminSection,
  AdminTable,
  adminErrorMessage,
  adminToast,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { useCommunityInspirations, useInspirationMutations } from "@/hooks/admin/use-admin-community-content";
import { useAdminUser } from "@/hooks/admin/use-admin-users";
import { UNAVAILABLE_TEXT, formatInt } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityInspiration } from "@/shared/community-content.types";

import { AUDIENCE_HELP, measuringSinceText } from "./content-format";
import { InspirationDialog } from "./inspiration-dialog";

import "@/styles/admin-community.css";

function media(url: string | null): string | undefined {
  return url ? (url.startsWith("/") ? getUploadUrl(url) : url) : undefined;
}

/**
 * O nome de quem publicou. A API da inspiração manda só o `author_id`, então o nome vem da conta — do mesmo
 * jeito que o cartão da aula busca o instrutor (`lesson-card.tsx`). O react-query junta os ids repetidos pela
 * chave da consulta, e o Admin não repete pedido em 4xx, então um autor que a ficha não acha custa uma ida só.
 * Quantas idas saem ao todo é o número de autores DISTINTOS da tabela inteira: esta lista não é paginada.
 *
 * É componente, e não um trecho dentro da `cell`, porque a `cell` é chamada por linha e hook não pode ser
 * chamado dentro dela. Mora aqui porque só esta aba usa.
 *
 * A reserva é o `Usuário {id}` que a coluna já mostrava: se a conta não vier, continua dando para identificar
 * a publicação pelo número, que é melhor do que não dizer nada.
 */
function AuthorName({ id }: { id: string | number }) {
  const user = useAdminUser(id);
  return <>{user.data?.name ?? (user.isLoading ? "…" : `Usuário ${id}`)}</>;
}

/** O "i" das colunas de audiência: o que a coluna conta e por que zero não quer dizer "ninguém viu". A data da
    medição não se repete aqui — fica uma vez por tela, na descrição da seção, como os 4 carimbos do Admin. */
function AudienceDefinition({ children }: { children: ReactNode }) {
  return (
    <>
      <AdminInfoPopover.Paragraph>{children}</AdminInfoPopover.Paragraph>
      <AdminInfoPopover.Paragraph>{AUDIENCE_HELP.notRetroactive}</AdminInfoPopover.Paragraph>
    </>
  );
}

/** Aba Inspirações: fotos e reels verticais da aba Conteúdos do app. */
export function CommunityInspirations() {
  const query = useCommunityInspirations();
  const { remove } = useInspirationMutations();
  const rows = query.data?.data;
  const measuring = measuringSinceText(query.data?.meta);
  // As colunas de audiência só existem quando o servidor mediu alguma coisa. Antes disso a tabela fica como
  // sempre foi, em vez de encher cada linha de "Não apurado".
  const measured = (rows ?? []).some((item) => item.audience !== undefined);
  const [editing, setEditing] = useState<CommunityInspiration | "new" | null>(null);
  const [deleting, setDeleting] = useState<CommunityInspiration | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();

  const columns: AdminTableColumn<CommunityInspiration>[] = [
    {
      key: "title",
      header: "Inspiração",
      width: "minmax(220px, 2.4fr)",
      primary: true,
      cell: (item) => (
        <span className="adm-content-cell">
          <span className="adm-content-thumb" data-ratio="tall" aria-hidden="true">
            {media(item.image_url) ? <img src={media(item.image_url)} alt="" /> : null}
          </span>
          <span>
            <b>{item.title}</b>
            <small>{item.video_url ? "Reel com vídeo" : "Só foto"}</small>
          </span>
        </span>
      ),
    },
    // Sem autor fica "—", como a coluna "Marca" ao lado. Nada de "Plataforma": para isso existe a Marca.
    { key: "author", header: "Autor", width: "minmax(120px, 1fr)", hideBelow: "sm", cell: (item) => (item.author_id !== null && item.author_id !== undefined && item.author_id !== "" ? <AuthorName id={item.author_id} /> : "—") },
    { key: "source", header: "Marca", width: "minmax(120px, 1fr)", hideBelow: "md", cell: (item) => item.source || "—" },
  ];

  if (measured) {
    // Duas contagens diferentes, de propósito: reproduções conta vezes tocadas, espectadores conta pessoas.
    // Nada de retenção aqui — inspiração pode ser foto, e "assistiu 50%" de uma foto não quer dizer nada.
    columns.push(
      {
        key: "plays",
        header: "Reproduções",
        width: "120px",
        align: "right",
        nowrap: true,
        hideBelow: "sm",
        cell: (item) => (item.audience ? formatInt(item.audience.plays_count) : UNAVAILABLE_TEXT),
        definition: <AudienceDefinition>{AUDIENCE_HELP.plays}</AudienceDefinition>,
      },
      {
        key: "viewers",
        header: "Espectadores",
        width: "120px",
        align: "right",
        nowrap: true,
        hideBelow: "sm",
        cell: (item) => (item.audience ? formatInt(item.audience.viewers_count) : UNAVAILABLE_TEXT),
        definition: <AudienceDefinition>{AUDIENCE_HELP.viewers}</AudienceDefinition>,
      },
    );
  }

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.id);
      adminToast.success("Inspiração excluída.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir a inspiração."));
    }
  };

  return (
    <>
      <AdminSection
        title="Inspirações"
        description={
          measuring
            ? `Fotos e reels verticais (9:16) da aba Conteúdos do app. ${measuring}.`
            : "Fotos e reels verticais (9:16) da aba Conteúdos do app."
        }
        flush
        actions={
          <button type="button" className="btn adm-btn-sm" onClick={() => setEditing("new")}>
            Nova inspiração
          </button>
        }
      >
        <AdminTable
          caption="Inspirações"
          columns={columns}
          rows={rows}
          rowKey={(item) => item.id}
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          retrying={query.isRefetching}
          empty={{ title: "Nenhuma inspiração cadastrada", description: "O app esconde a fileira de inspirações até haver conteúdo. Use “Nova inspiração” para começar." }}
          rowActions={(item) => (
            <AdminActionMenu
              iconOnly
              variant="ghost"
              ariaLabel={`Ações de “${item.title}”`}
              items={[
                { id: "edit", label: "Editar", onSelect: () => setEditing(item) },
                { id: "delete", label: "Excluir", tone: "danger", onSelect: () => (setDeleteError(undefined), setDeleting(item)) },
              ]}
            />
          )}
        />
      </AdminSection>

      {editing ? <InspirationDialog inspiration={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Inspiração · ${deleting.title}` : undefined}
        title="Excluir esta inspiração?"
        description="Ela some do app. Não dá para desfazer."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir inspiração"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

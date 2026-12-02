import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminLoadMore,
  AdminSkeleton,
  adminErrorMessage,
  adminToast,
} from "@/components/admin/platform";
import { fromAdminMessage, type ChatMessage } from "@/components/groups/workspace/chat-message";
import { GroupChatPanel } from "@/components/groups/workspace/group-chat-panel";
import type { ComposerFile, ComposerRules } from "@/components/groups/workspace/group-composer";
import { GroupDeleteMessage } from "@/components/groups/workspace/group-delete-message";
import { GroupSummaryCard, type GroupSummaryView } from "@/components/groups/workspace/group-summary-card";
import { entryLabel, PvOverlay } from "@/components/groups/pv-group";
import { Av, I } from "@/components/prototype/ui";
import { useAuth } from "@/contexts/auth-context";
import {
  useAddGroupModerator,
  useCreateGroupPost,
  useDeleteGroup,
  useDeleteGroupMessage,
  useDeleteGroupPost,
  useGroup,
  useGroupMessages,
  useGroupPosts,
  useRemoveGroupModerator,
  useUpdateGroup,
  useUploadGroupCover,
} from "@/hooks/use-groups";
import { formatDate, formatInt } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import {
  COMMUNITY_VIDEO_LIMITS,
  GROUP_COVER_LIMITS,
  probeVideoFile,
  uploadCommunityImage,
  uploadCommunityVideo,
  validateCommunityVideoFile,
  validateGroupCoverFile,
} from "@/shared/services/groups";
import type { CommunityGroupDetail, GroupPost } from "@/shared/types";

import { GROUPS_TAB_SEARCH } from "./community-search";
import { GroupEditDialog, GroupSideDialog } from "./group-admin-dialogs";
import { AddCreatorsDialog, GroupMembers } from "./group-members-tab";

import "@/styles/admin-community.css";

/** Texto de apoio de um número só com ícone: "12 curtidas". */
function countText(count: number, singular: string, plural: string): string {
  return `${formatInt(count)} ${count === 1 ? singular : plural}`;
}

/**
 * Diálogo de um grupo (`/admin/groups/$groupId`): conteúdos (moderação), moderadores e edição. Abre por cima da aba
 * Grupos. Carregando, o título é um esqueleto; com erro ou grupo inexistente, o diálogo diz o que houve.
 */
export function GroupDetailDialog({ groupId }: { groupId: string }) {
  const navigate = useNavigate();
  const { data: group, isLoading, error, refetch, isFetching } = useGroup(groupId);
  const titleId = useId();
  // Volta para a aba Grupos (sem a busca, a Comunidade abriria no Feed).
  const close = () => navigate({ to: "/admin/groups", search: GROUPS_TAB_SEARCH });

  if (isLoading || error || !group) {
    const notFound = !isLoading && (!error || (error as { status?: number }).status === 404);
    return (
      <PvOverlay onClose={close} className="wide gpd" label="Grupo" labelledBy={isLoading ? undefined : titleId}>
        <div className="sh-h cm-h">
          <div className="gpx-dh">
            <div>
              <small>Grupo</small>
              {isLoading ? (
                <h2>
                  <AdminSkeleton width={220} height={26} radius={8} />
                  <span className="adm-sr" role="status">
                    Carregando grupo…
                  </span>
                </h2>
              ) : (
                <h2 id={titleId}>{notFound ? "Grupo não encontrado" : "Não foi possível abrir o grupo"}</h2>
              )}
            </div>
          </div>
          <button type="button" className="round" onClick={close} aria-label="Fechar">
            <I n="x" cls="sm" />
          </button>
        </div>
        <div className="gpx-db">
          {isLoading ? null : notFound ? (
            <AdminEmptyState compact icon="search" title="Não encontramos este grupo" description="Ele pode ter sido removido." />
          ) : (
            <AdminErrorState
              compact
              title="Não foi possível abrir o grupo"
              message={error instanceof Error ? error.message : undefined}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          )}
        </div>
        <div className="cm-f">
          <span style={{ flex: 1 }} />
          <button type="button" className="btn out" onClick={close}>
            Fechar
          </button>
        </div>
      </PvOverlay>
    );
  }

  return <GroupDetail group={group} onClose={close} />;
}

/** Regras de anexo do chat do Admin: uma foto (5 MB) ou um vídeo (100 MB), como o compositor de antes. */
const ADMIN_COMPOSER_RULES: ComposerRules = {
  accept: [...GROUP_COVER_LIMITS.acceptedMimes, ...COMMUNITY_VIDEO_LIMITS.acceptedMimes],
  maxBytes: COMMUNITY_VIDEO_LIMITS.maxBytes,
  maxPdfs: 0,
  allowVideo: true,
  dropHint: "1 foto (JPG, PNG, WebP) ou 1 vídeo (MP4, MOV, WebM)",
};

/**
 * Um grupo do Admin, na mesma estrutura do grupo da marca: o cartão do grupo (resumo e participantes) à esquerda e o chat à
 * direita. O que só o Admin faz (editar, moderadores, publicações do feed, capa e arquivar) fica no menu "⋯" do cartão.
 */
function GroupDetail({ group, onClose }: { group: CommunityGroupDetail; onClose: () => void }) {
  const groupId = group.id;
  const { user } = useAuth();
  const titleId = useId();
  const [view, setView] = useState<GroupSummaryView>("sum");
  const [adding, setAdding] = useState(false);
  const [side, setSide] = useState<"edit" | "mods" | "posts" | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [deletingMessage, setDeletingMessage] = useState<ChatMessage | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // O envio de mídia avisa que está em andamento: o diálogo não fecha no meio.
  const [composing, setComposing] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const archived = !!group.deleted_at;
  const locked = group.entry_locked === true;

  const updateMutation = useUpdateGroup(groupId);
  const deleteMutation = useDeleteGroup();
  const uploadCover = useUploadGroupCover();
  const createMessage = useCreateGroupPost(groupId);
  const deleteMessage = useDeleteGroupMessage(groupId);
  const messagesQuery = useGroupMessages(groupId);
  const busy = updateMutation.isPending || uploadCover.isPending || deleteMutation.isPending || composing;

  const messages = useMemo(() => {
    const seen = new Set<string>();
    return (messagesQuery.data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((m) => fromAdminMessage(m, user?.id !== undefined && String(m.author?.id) === String(user.id)));
  }, [messagesQuery.data, user?.id]);

  /** Sobe a foto ou o vídeo (com o poster) e manda a mensagem ao chat em nome do admin logado. */
  const sendMessage = async (text: string, files: ComposerFile[]) => {
    const image = files.find((f) => f.kind === "image");
    const video = files.find((f) => f.kind === "video");
    let imageUrl: string | null = null;
    let videoUrl: string | null = null;
    let posterUrl: string | null = null;
    if (image) {
      const problem = validateGroupCoverFile(image.file);
      if (problem) throw new Error(problem);
      imageUrl = (await uploadCommunityImage(image.file)).url;
    }
    if (video) {
      const problem = validateCommunityVideoFile(video.file);
      if (problem) throw new Error(problem);
      const { durationSeconds, poster } = await probeVideoFile(video.file);
      if (durationSeconds > COMMUNITY_VIDEO_LIMITS.maxDurationSeconds) {
        throw new Error(`O vídeo tem ${Math.round(durationSeconds)}s e o limite é de ${COMMUNITY_VIDEO_LIMITS.maxDurationSeconds / 60} minutos.`);
      }
      videoUrl = (await uploadCommunityVideo(video.file)).url;
      if (poster) {
        try {
          posterUrl = (await uploadCommunityImage(poster)).url;
        } catch {
          posterUrl = null;
        }
      }
    }
    await createMessage.mutateAsync({
      content: text,
      image_url: imageUrl,
      ...(videoUrl ? { video_url: videoUrl, video_thumbnail_url: posterUrl } : {}),
    });
  };

  const changeCover = async (file: File) => {
    const problem = validateGroupCoverFile(file);
    if (problem) {
      adminToast.error(problem);
      return;
    }
    try {
      const uploaded = await uploadCover.mutateAsync(file);
      await updateMutation.mutateAsync({ cover_url: uploaded.url });
      adminToast.success("Capa do grupo atualizada.");
    } catch (err) {
      adminToast.error(adminErrorMessage(err, "Não foi possível trocar a capa."));
    }
  };

  const confirmDeleteMessage = async () => {
    if (!deletingMessage) return;
    setDeleteError(null);
    try {
      await deleteMessage.mutateAsync(deletingMessage.id);
      adminToast.success("Mensagem apagada");
      setDeletingMessage(null);
    } catch (err) {
      setDeleteError(adminErrorMessage(err, "Não foi possível apagar."));
    }
  };

  const handleArchive = async () => {
    setArchiveError(null);
    try {
      await deleteMutation.mutateAsync(groupId);
      adminToast.success("Grupo arquivado");
      onClose();
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : "Não foi possível arquivar.");
    }
  };

  const requirement = entryLabel(group.required_level, group.required_hype_points);
  const accessText = locked ? "Só por convite" : requirement === "Aberto" ? "Qualquer criador" : requirement;
  const logo = (size: number) => (group.cover_url ? <img src={getUploadUrl(group.cover_url)} alt="" /> : <Av name={group.name} size={size} />);

  return (
    <PvOverlay onClose={onClose} busy={busy} className="wide gpw" labelledBy={titleId}>
      <div className="sh-h cm-h">
        <div>
          <small>Comunidade</small>
          <h2 id={titleId}>{group.name}</h2>
        </div>
        <button type="button" className="round" onClick={onClose} disabled={busy} aria-label="Fechar">
          <I n="x" cls="sm" />
        </button>
      </div>

      <div className="gpw-b">
        <div className="gcm">
          <GroupSummaryCard
            id={groupId}
            name={group.name}
            subtitle={archived ? "Grupo arquivado" : group.is_official ? "Grupo oficial da comunidade" : "Grupo da comunidade"}
            description={group.description}
            coverUrl={group.cover_url}
            badge={
              group.is_official ? (
                <span className="gpx-seal" title="Grupo oficial">
                  <I n="seal" cls="sm" />
                  <span className="sr-only">Oficial</span>
                </span>
              ) : null
            }
            joined={group.members_count}
            tiles={[
              { label: "Entrada", value: accessText, on: !locked },
              { label: "Moderadores", value: formatInt(group.moderators.length) },
            ]}
            canWrite={!archived}
            addLabel="Adicionar criadores ao grupo"
            onAdd={() => setAdding(true)}
            menuHeading={`Entrada: ${accessText.toLowerCase()}`}
            menuItems={[
              { id: "edit", label: "Editar grupo", icon: "gear", onSelect: () => setSide("edit") },
              { id: "mods", label: "Moderadores", icon: "shield", onSelect: () => setSide("mods") },
              { id: "posts", label: "Publicações do feed", icon: "file", onSelect: () => setSide("posts") },
              {
                id: "cover",
                label: uploadCover.isPending ? "Enviando capa…" : group.cover_url ? "Alterar capa" : "Adicionar capa",
                icon: "image",
                separatorBefore: true,
                disabled: uploadCover.isPending,
                onSelect: () => coverInputRef.current?.click(),
              },
              ...(archived ? [] : [{ id: "archive", label: "Arquivar grupo", icon: "trash", tone: "danger" as const, separatorBefore: true, onSelect: () => setArchiveOpen(true) }]),
            ]}
            view={view}
            onViewChange={setView}
            participantsSubtitle={`${group.members_count} no grupo`}
            // Só busca os participantes quando a visão é aberta.
            participants={view === "part" ? <GroupMembers groupId={groupId} locked={locked} /> : null}
          >
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void changeCover(file);
              }}
            />
          </GroupSummaryCard>

          <GroupChatPanel
            name={group.name}
            logo={logo(40)}
            membersCount={group.members_count}
            canWrite={!archived}
            readOnlyNote="Grupo arquivado: não recebe mensagens novas."
            rules={ADMIN_COMPOSER_RULES}
            onSend={sendMessage}
            onPendingChange={setComposing}
            feed={{
              messages,
              loading: messagesQuery.isLoading,
              error: messagesQuery.error ? (messagesQuery.error as Error).message : null,
              hasMore: !!messagesQuery.hasNextPage,
              loadingMore: messagesQuery.isFetchingNextPage,
              onLoadMore: () => void messagesQuery.fetchNextPage(),
              onDelete: (message) => {
                setDeleteError(null);
                setDeletingMessage(message);
              },
              emptyHint: "Quando os participantes ou você escreverem, a conversa aparece aqui.",
            }}
          />
        </div>
      </div>

      {deletingMessage ? (
        <GroupDeleteMessage
          message={deletingMessage}
          pending={deleteMessage.isPending}
          error={deleteError}
          onConfirm={() => void confirmDeleteMessage()}
          onClose={() => setDeletingMessage(null)}
        />
      ) : null}
      {adding ? <AddCreatorsDialog groupId={groupId} onClose={() => setAdding(false)} /> : null}
      {side === "edit" ? <GroupEditDialog group={group} onClose={() => setSide(null)} /> : null}
      {side === "mods" ? (
        <GroupSideDialog eyebrow={`Grupo · ${group.name}`} title="Moderadores" onClose={() => setSide(null)}>
          <GroupModerators groupId={groupId} moderators={group.moderators} />
        </GroupSideDialog>
      ) : null}
      {side === "posts" ? (
        <GroupSideDialog eyebrow={`Grupo · ${group.name}`} title="Publicações do feed" onClose={() => setSide(null)}>
          <GroupContent groupId={groupId} />
        </GroupSideDialog>
      ) : null}

      <AdminConfirmDialog
        open={archiveOpen}
        tone="danger"
        eyebrow={`Grupo · ${group.name}`}
        title="Arquivar este grupo?"
        description="O grupo deixa de aparecer no app dos criadores. As conversas e as publicações continuam guardadas."
        reason={false}
        confirmLabel="Arquivar"
        pending={deleteMutation.isPending}
        pendingLabel="Arquivando…"
        error={archiveError}
        onConfirm={() => void handleArchive()}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setArchiveOpen(false);
          setArchiveError(null);
        }}
      />
    </PvOverlay>
  );
}

// ---------------------------------------------------------------------------
// Aba: Publicações (moderação dos posts do feed)
// ---------------------------------------------------------------------------

function GroupContent({ groupId }: { groupId: string }) {
  const { data, isLoading, error, hasNextPage, fetchNextPage, isFetchingNextPage, refetch, isRefetching } =
    useGroupPosts(groupId);
  const deletePost = useDeleteGroupPost(groupId);
  const [removing, setRemoving] = useState<GroupPost | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const posts = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);

  const closeRemove = () => {
    if (deletePost.isPending) return;
    setRemoving(null);
    setRemoveError(null);
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveError(null);
    try {
      await deletePost.mutateAsync(removing.id);
      adminToast.success("Conteúdo removido");
      setRemoving(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Não foi possível remover.");
    }
  };

  let list: ReactNode;
  if (isLoading) {
    list = <AdminListSkeleton variant="timeline" rows={3} ariaLabel="Carregando conteúdos…" />;
  } else if (error) {
    list = (
      <AdminErrorState
        compact
        title="Não foi possível carregar os conteúdos"
        message={error instanceof Error ? error.message : undefined}
        onRetry={() => void refetch()}
        retrying={isRefetching}
      />
    );
  } else if (posts.length === 0) {
    list = (
      <AdminEmptyState compact icon="file" title="Nenhuma publicação no feed" description="As publicações que os membros fazem neste grupo aparecem aqui, para moderar. A conversa fica na aba Conversa." />
    );
  } else {
    list = (
      <>
        <div className="gpx-pl">
          {posts.map((p) => {
            const video = getUploadUrl(p.video_url);
            const poster = getUploadUrl(p.video_thumbnail_url);
            const image = getUploadUrl(p.image_url);
            return (
              <div key={p.id} className="gpx-pr">
                <Av name={p.author.name} src={p.author.avatar_url ?? undefined} size={48} />
                <div className="gpx-pt">
                  <b>
                    {p.author.name}
                    <em>{formatDate(p.created_at)}</em>
                  </b>
                  <p style={{ whiteSpace: "pre-wrap" }}>{p.content}</p>
                  {video ? (
                    <video
                      className="gpx-md"
                      src={video}
                      poster={poster}
                      controls
                      playsInline
                      preload={poster ? "none" : "metadata"}
                      aria-label="Vídeo do post"
                    />
                  ) : image ? (
                    <img className="gpx-md im" src={image} alt="Conteúdo do post" loading="lazy" />
                  ) : null}
                  <small style={{ marginTop: 6 }}>
                    <span role="img" aria-label={countText(p.likes_count, "curtida", "curtidas")}>
                      <I n="heart" cls="sm" />
                      <span aria-hidden="true">{formatInt(p.likes_count)}</span>
                    </span>
                    &nbsp;&nbsp;
                    <I n="msg" cls="sm" />
                    {countText(p.comments_count, "comentário", "comentários")}
                  </small>
                </div>
                <button
                  type="button"
                  className="btn ghost red"
                  aria-label={`Remover o conteúdo de ${p.author.name}`}
                  onClick={() => setRemoving(p)}
                >
                  <I n="trash" cls="sm" />
                  Remover
                </button>
              </div>
            );
          })}
        </div>
        <AdminLoadMore
          loaded={posts.length}
          hasMore={!!hasNextPage}
          loading={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
          noun={{ singular: "conteúdo", plural: "conteúdos" }}
        />
      </>
    );
  }

  return (
    <>
      {list}
      <AdminConfirmDialog
        open={removing !== null}
        tone="danger"
        eyebrow={removing ? `Conteúdo de ${removing.author.name}` : undefined}
        title="Remover este conteúdo?"
        description="O conteúdo deixa de aparecer no grupo. Esta ação não pode ser desfeita."
        reason={false}
        confirmLabel="Remover"
        pending={deletePost.isPending}
        pendingLabel="Removendo…"
        error={removeError}
        onConfirm={() => void confirmRemove()}
        onClose={closeRemove}
      >
        {removing?.content ? <blockquote className="adm-com-quote">{removing.content}</blockquote> : null}
      </AdminConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------------------
// Aba: Moderadores
// ---------------------------------------------------------------------------

type Moderator = CommunityGroupDetail["moderators"][number];

function GroupModerators({ groupId, moderators }: { groupId: string; moderators: CommunityGroupDetail["moderators"] }) {
  const [userId, setUserId] = useState("");
  const [removing, setRemoving] = useState<Moderator | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const addMod = useAddGroupModerator(groupId);
  const removeMod = useRemoveGroupModerator(groupId);
  const inputId = useId();

  const handleAdd = async () => {
    const id = userId.trim();
    if (!id) {
      adminToast.error("Informe o ID do usuário.");
      return;
    }
    try {
      await addMod.mutateAsync(id);
      adminToast.success("Moderador adicionado");
      setUserId("");
    } catch (err) {
      adminToast.error(adminErrorMessage(err, "Não foi possível adicionar."));
    }
  };

  const closeRemove = () => {
    if (removeMod.isPending) return;
    setRemoving(null);
    setRemoveError(null);
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveError(null);
    try {
      await removeMod.mutateAsync(removing.id);
      adminToast.success("Moderador removido");
      setRemoving(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Não foi possível remover.");
    }
  };

  return (
    <>
      <div className="gpx-ml">
        {moderators.length === 0 ? (
          <p className="gpx-nm">Este grupo ainda não tem moderadores.</p>
        ) : (
          moderators.map((m) => (
            <div key={m.id} className="gpx-mr">
              <Av name={m.name} src={m.avatar_url ?? undefined} size={48} />
              <div>
                <b>{m.name}</b>
                <small>@{m.username} · Moderador</small>
              </div>
              <button
                type="button"
                className="btn ghost red"
                aria-label={`Remover o moderador ${m.name}`}
                onClick={() => setRemoving(m)}
              >
                Remover
              </button>
            </div>
          ))
        )}
      </div>
      <div className="gpx-ad">
        <label className="n4l" htmlFor={inputId}>
          Adicionar moderador
        </label>
        <div className="gpx-add">
          <input
            id={inputId}
            className="cm-in"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAdd();
            }}
            placeholder="ID (UUID) do usuário"
            autoComplete="off"
          />
          <button type="button" className="btn" onClick={handleAdd} disabled={addMod.isPending}>
            <I n="plus" cls="sm" />
            {addMod.isPending ? "Adicionando…" : "Adicionar"}
          </button>
        </div>
      </div>

      <AdminConfirmDialog
        open={removing !== null}
        tone="danger"
        eyebrow={removing ? `Moderador · ${removing.name}` : undefined}
        title="Remover moderador?"
        description={removing ? `${removing.name} deixa de moderar este grupo.` : undefined}
        reason={false}
        confirmLabel="Remover"
        pending={removeMod.isPending}
        pendingLabel="Removendo…"
        error={removeError}
        onConfirm={() => void confirmRemove()}
        onClose={closeRemove}
      />
    </>
  );
}

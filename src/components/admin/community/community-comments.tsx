/**
 * Comentários de uma publicação, dentro do item do feed.
 *
 * Só aparece quando o moderador abre: o feed traz 20 publicações por página, e buscar os
 * comentários de todas seria 20 requisições para ler, no máximo, uma delas.
 *
 * As respostas são de 1 nível (é o que a API guarda) e vêm por outra rota, abertas fio a
 * fio pelo mesmo motivo.
 */
import { useState } from "react";
import { CommunityLabelChip } from "./community-label-chip";

import {
  AdminAvatar,
  AdminConfirmDialog,
  AdminErrorState,
  AdminIconButton,
  AdminLink,
  AdminLoadMore,
  adminToast,
} from "@/components/admin/platform";
import { linkify } from "@/components/chat/linkify";
import { userDetailLink } from "@/components/admin/users/admin-users-links";
import {
  usePostCommentReplies,
  usePostComments,
  useDeletePostComment,
} from "@/hooks/use-community-posts";
import { formatDateTime, formatInt, formatRelativeTime } from "@/lib/admin/format";
import type { PostComment } from "@/shared/services/community-posts";

import { VerifiedBadge } from "./verified-badge";

/** A mesma guarda do feed: só vira link o id que a ficha aceita. */
const USER_ID = /^\d+$/;

/**
 * Texto do erro para quem modera — nunca o cru do servidor, que é a regra do
 * `describeAdminError` ("Nunca expõe erro técnico cru").
 *
 * O 404 aqui tem um significado só: o servidor ainda não subiu a rota. Sem este caso, a tela
 * mostrava o corpo do Express — "Cannot GET /api/backoffice/admin/community/posts/…" — que não
 * diz nada a um administrador. A frase segue a que o Admin já usa quando falta rota
 * (`audit-actor-picker.tsx`, `admin-workspace-picker.tsx`).
 *
 * `undefined` devolve a decisão ao `AdminErrorState`, que cai no `describeAdminError`.
 */
function commentsErrorMessage(error: unknown): string | undefined {
  const status = (error as { status?: number } | null)?.status;
  if (status === 404) return "Os comentários ainda não estão disponíveis no servidor.";
  return undefined;
}

function AuthorName({ author }: { author: PostComment["author"] }) {
  if (!USER_ID.test(String(author.id))) return <>{author.name}</>;
  return (
    <AdminLink to={userDetailLink(author.id)} className="adm-com-author">
      {author.name}
    </AdminLink>
  );
}

function CommentRow({
  comment,
  postId,
  onRemove,
}: {
  comment: PostComment;
  postId: string;
  onRemove: (comment: PostComment) => void;
}) {
  const [openReplies, setOpenReplies] = useState(false);
  const replies = usePostCommentReplies(postId, comment.id, openReplies);
  const replyItems = replies.data?.pages.flatMap((page) => page.items) ?? [];
  const hasReplies = comment.replies_count > 0;

  return (
    <li className="adm-com-c">
      <AdminAvatar name={comment.author.name} photo={comment.author.avatar_url} size={28} />
      <div className="adm-com-c-body">
        <p className="adm-com-c-meta">
          <b>
            <AuthorName author={comment.author} />
          </b>
          {comment.author.is_verified ? <VerifiedBadge /> : null}
          {/* O personagem também comenta: a mesma etiqueta da publicação, pelo mesmo motivo. */}
          {comment.author.is_persona ? <span className="adm-com-chip">Personagem</span> : null}
          {comment.author.label ? <CommunityLabelChip label={comment.author.label} /> : null}
          <time dateTime={comment.created_at} title={formatDateTime(comment.created_at)}>
            {formatRelativeTime(comment.created_at)}
          </time>
        </p>
        <p className="adm-com-c-text">{linkify(comment.content)}</p>

        {hasReplies ? (
          <button
            type="button"
            className="adm-textlink adm-com-c-more"
            aria-expanded={openReplies}
            onClick={() => setOpenReplies((v) => !v)}
          >
            {openReplies
              ? "Ocultar respostas"
              : `Ver ${formatInt(comment.replies_count)} ${comment.replies_count === 1 ? "resposta" : "respostas"}`}
          </button>
        ) : null}

        {openReplies ? (
          replies.isError ? (
            <AdminErrorState
              compact
              title="Não foi possível carregar as respostas"
              error={replies.error}
              message={commentsErrorMessage(replies.error)}
              onRetry={() => void replies.refetch()}
              retrying={replies.isRefetching}
            />
          ) : (
            <ul className="adm-com-c-replies">
              {replyItems.map((reply) => (
                <CommentRow key={reply.id} comment={reply} postId={postId} onRemove={onRemove} />
              ))}
              {replies.isPending ? <li className="adm-com-c-load">Carregando…</li> : null}
              {replies.hasNextPage ? (
                <li>
                  <button
                    type="button"
                    className="adm-textlink adm-com-c-more"
                    disabled={replies.isFetchingNextPage}
                    onClick={() => void replies.fetchNextPage()}
                  >
                    {replies.isFetchingNextPage ? "Carregando…" : "Ver mais respostas"}
                  </button>
                </li>
              ) : null}
            </ul>
          )
        ) : null}
      </div>
      <AdminIconButton
        icon="trash"
        tone="danger"
        label={`Remover o comentário de ${comment.author.name}`}
        onClick={() => onRemove(comment)}
      />
    </li>
  );
}

export function CommunityComments({ postId, count }: { postId: string; count: number }) {
  const [removing, setRemoving] = useState<PostComment | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const query = usePostComments(postId, true);
  const remove = useDeletePostComment(postId);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  const closeRemove = () => {
    if (remove.isPending) return;
    setRemoving(null);
    setRemoveError(null);
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveError(null);
    try {
      await remove.mutateAsync(removing.id);
      adminToast.success("Comentário removido");
      setRemoving(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Não foi possível remover o comentário.");
    }
  };

  return (
    <div className="adm-com-cs">
      {query.isPending ? (
        <p className="adm-com-c-load">Carregando comentários…</p>
      ) : query.isError ? (
        <AdminErrorState
          compact
          title="Não foi possível carregar os comentários"
          error={query.error}
          message={commentsErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isRefetching}
        />
      ) : items.length === 0 ? (
        /* O número vem do servidor e pode estar à frente da lista: alguém apagou entre a
           busca do feed e esta. Dizer isso é melhor do que mostrar uma lista vazia muda. */
        <p className="adm-com-c-load">
          {count > 0 ? "Os comentários desta publicação não estão mais disponíveis." : "Nenhum comentário ainda."}
        </p>
      ) : (
        <>
          <ul className="adm-com-c-list">
            {items.map((comment) => (
              <CommentRow key={comment.id} comment={comment} postId={postId} onRemove={setRemoving} />
            ))}
          </ul>
          {query.hasNextPage ? (
            <AdminLoadMore
              loaded={items.length}
              hasMore
              loading={query.isFetchingNextPage}
              onLoadMore={() => void query.fetchNextPage()}
              noun={{ singular: "comentário", plural: "comentários" }}
            />
          ) : null}
        </>
      )}

      <AdminConfirmDialog
        open={removing !== null}
        tone="danger"
        eyebrow={removing ? `Comentário de ${removing.author.name}` : undefined}
        title="Remover este comentário?"
        description={
          removing && removing.replies_count > 0
            ? "As respostas deste comentário também saem do ar. Esta ação não pode ser desfeita."
            : "O comentário deixa de aparecer no app para todos os criadores. Esta ação não pode ser desfeita."
        }
        reason={false}
        confirmLabel="Remover"
        pending={remove.isPending}
        pendingLabel="Removendo…"
        error={removeError}
        onConfirm={() => void confirmRemove()}
        onClose={closeRemove}
      >
        {removing ? <blockquote className="adm-com-quote">{removing.content}</blockquote> : null}
      </AdminConfirmDialog>
    </div>
  );
}

/**
 * Comentários de uma publicação, dentro do item do feed.
 *
 * Só aparece quando o moderador abre: o feed traz 20 publicações por página, e buscar os
 * comentários de todas seria 20 requisições para ler, no máximo, uma delas.
 *
 * As respostas são de 1 nível (é o que a API guarda) e vêm por outra rota, abertas fio a
 * fio pelo mesmo motivo.
 */
import { useState, type ReactNode } from "react";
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
import { ChatComposer } from "@/components/chat/composer";
import { isAdminApiError } from "@/lib/admin/admin-client";
import { describeAdminError } from "@/lib/admin/admin-errors";
import { linkify } from "@/components/chat/linkify";
import { userDetailLink } from "@/components/admin/users/admin-users-links";
import {
  useCreatePostComment,
  usePostCommentReplies,
  usePostComments,
  useDeletePostComment,
} from "@/hooks/use-community-posts";
import { formatDateTime, formatInt, formatRelativeTime } from "@/lib/admin/format";
import { ROUTE_MISSING } from "@/lib/admin/labels";
import { COMMENT_CONTENT_MAX, type PostComment } from "@/shared/services/community-posts";

import { CommunityAuthorPicker, type AuthorOption } from "./community-author-picker";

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

/**
 * Erro ao comentar ou responder.
 *
 * O 404 aqui é AMBÍGUO: ou a rota ainda não subiu, ou o alvo deixou de existir. Mandar esperar um
 * deploy por causa de um post que alguém apagou é a mesma instrução falsa que o `label_not_found`
 * dava — por isso o `ROUTE_MISSING` fica por ÚLTIMO, valendo só quando não veio código nenhum.
 *
 * Os três códigos já existem na API e já passam pelo filtro dela; nenhum foi inventado aqui.
 */
function sendCommentError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  const status = (err as { status?: number } | null)?.status;
  if (code === "post_not_found") return "Esta publicação não existe mais. Alguém pode tê-la removido.";
  if (code === "comment_not_found") return "Esse comentário não existe mais. Alguém pode tê-lo removido.";
  // A mesma frase da caixa de publicar: é o mesmo código e o mesmo erro, então é o mesmo texto.
  if (code === "author_not_official") return "Essa conta perdeu o selo de conta oficial. Escolha outra.";
  if (!code && status === 404) return ROUTE_MISSING;
  return err instanceof Error && err.message ? err.message : "Não foi possível comentar. Tente novamente.";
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
  respondendo,
  aoResponder,
  caixaDeResposta,
  respostasAbertas,
  aoAlternarRespostas,
}: {
  comment: PostComment;
  postId: string;
  onRemove: (comment: PostComment) => void;
  /** Id do comentário cuja caixa de resposta está aberta — uma por vez no painel inteiro. */
  respondendo: string | null;
  aoResponder: (comment: PostComment) => void;
  caixaDeResposta: (comment: PostComment) => ReactNode;
  /** Sobe para o painel porque responder com sucesso precisa ABRIR as respostas de quem recebeu. */
  respostasAbertas: ReadonlySet<string>;
  aoAlternarRespostas: (id: string) => void;
}) {
  const openReplies = respostasAbertas.has(comment.id);
  const aberta = respondendo === comment.id;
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

        <p className="adm-com-c-acoes">
          <button
            type="button"
            className="adm-textlink adm-com-c-more"
            data-responder={comment.id}
            aria-expanded={aberta}
            aria-controls={`resp-${comment.id}`}
            onClick={() => aoResponder(comment)}
          >
            {aberta ? "Fechar resposta" : "Responder"}
          </button>
          {hasReplies ? (
            <button
              type="button"
              className="adm-textlink adm-com-c-more"
              aria-expanded={openReplies}
              onClick={() => aoAlternarRespostas(comment.id)}
            >
              {openReplies
                ? "Ocultar respostas"
                : `Ver ${formatInt(comment.replies_count)} ${comment.replies_count === 1 ? "resposta" : "respostas"}`}
            </button>
          ) : null}
        </p>

        {aberta ? (
          <section
            className="adm-com-c-caixa"
            id={`resp-${comment.id}`}
            aria-label={`Responder a ${comment.author.name}`}
          >
            {caixaDeResposta(comment)}
          </section>
        ) : null}


        {openReplies ? (
          replies.isError ? (
            /* Na mesma lista, "Carregando…" é uma linha discreta de 13px; o erro tem que ter o
               mesmo tamanho. O AdminErrorState, mesmo `compact`, empilha ícone, título, texto e
               botão — é estado de PÁGINA, e dentro de um fio de respostas parecia que a tela
               inteira tinha quebrado por causa de um fio que não carregou. O resto do painel
               continua ali, legível, e é isso que a tela tem que dizer.

               O "Tentar de novo" some quando repetir não pode dar certo (registro que não existe,
               permissão que falta), pela mesma razão do AdminErrorState: botão que não adianta é
               promessa falsa. */
            <p className="adm-com-c-load" role="alert">
              {commentsErrorMessage(replies.error) ??
                (isAdminApiError(replies.error)
                  ? describeAdminError(replies.error)
                  : "Não foi possível carregar as respostas.")}{" "}
              {!isAdminApiError(replies.error, "NOT_FOUND") &&
              !isAdminApiError(replies.error, "FORBIDDEN") ? (
                <button
                  type="button"
                  className="adm-textlink"
                  disabled={replies.isRefetching}
                  onClick={() => void replies.refetch()}
                >
                  {replies.isRefetching ? "Tentando…" : "Tentar de novo"}
                </button>
              ) : null}
            </p>
          ) : (
            <ul className="adm-com-c-replies">
              {replyItems.map((reply) => (
                <CommentRow
                  key={reply.id}
                  comment={reply}
                  postId={postId}
                  onRemove={onRemove}
                  respondendo={respondendo}
                  aoResponder={aoResponder}
                  caixaDeResposta={caixaDeResposta}
                  respostasAbertas={respostasAbertas}
                  aoAlternarRespostas={aoAlternarRespostas}
                />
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
  /**
   * De quem sai o comentário: UMA escolha para o painel inteiro, valendo para a caixa de cima e
   * para toda resposta. Um seletor por linha deixaria responder como dois personagens diferentes
   * na mesma conversa sem ninguém perceber.
   */
  const [author, setAuthor] = useState<AuthorOption | null>(null);
  /** Uma caixa de resposta por vez: dois rascunhos meio escritos somem de vista numa lista que rola. */
  const [respondendo, setRespondendo] = useState<string | null>(null);
  /** Quais comentários estão com as respostas à mostra. Mora aqui porque o envio precisa abrir. */
  const [respostasAbertas, setRespostasAbertas] = useState<ReadonlySet<string>>(new Set());
  const alternarRespostas = (id: string) =>
    setRespostasAbertas((atual) => {
      const proximo = new Set(atual);
      if (!proximo.delete(id)) proximo.add(id);
      return proximo;
    });
  /** O erro mora na caixa que enviou — `null` é a de cima —, senão aparece debaixo da caixa errada. */
  const [sendError, setSendError] = useState<{ id: string | null; message: string } | null>(null);
  const query = usePostComments(postId, true);
  const remove = useDeletePostComment(postId);
  const create = useCreatePostComment(postId);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  /**
   * `parentId` é o comentário em que se clicou Responder — é o que vai para a API, que sobe
   * sozinha até a raiz e notifica a pessoa certa. `raizId` é onde a resposta VAI APARECER, que é
   * sempre a raiz: abrir as respostas do item clicado mostraria a lista errada (e, quando ele já
   * é uma resposta, pediria respostas de uma resposta).
   */
  const enviar = (body: string, parentId: string | null, raizId?: string) => {
    // Como na caixa de publicar: o campo fica vivo e a falta da conta se diz no envio. Bloquear o
    // campo trocaria o texto de ajuda por "Envio indisponível" e impediria até rascunhar.
    if (!author) {
      setSendError({ id: parentId, message: "Escolha de qual conta o comentário sai." });
      return;
    }
    setSendError(null);
    create.mutate(
      { content: body, authorId: Number(author.id), parentId },
      {
        onSuccess: () => {
          adminToast.success(parentId ? "Resposta publicada" : "Comentário publicado");
          if (parentId) {
            // Sem isto quem respondeu fecha a caixa e não vê a própria resposta: a lista de
            // respostas só recarrega quando está à mostra.
            if (raizId) setRespostasAbertas((atual) => new Set(atual).add(raizId));
            // O composer devolve o foco ao próprio campo num rAF, mas ele some junto com a caixa;
            // o foco cairia no corpo da página. Volta para o botão que a abriu.
            requestAnimationFrame(() => {
              document.querySelector<HTMLElement>(`[data-responder="${CSS.escape(parentId)}"]`)?.focus();
            });
          }
          setRespondendo(null);
        },
        onError: (err) => setSendError({ id: parentId, message: sendCommentError(err) }),
      },
    );
  };

  const caixa = (parentId: string | null, nome?: string, raizId?: string) => (
    <>
      {/* Na resposta o seletor não aparece, e o campo diz "Responder a Fulano" — a quem, não por
          quem. Rolado para baixo dá para esquecer que se fala como personagem, e quem recebe o
          aviso no celular vê o personagem. A cara de quem assina resolve sem repetir o controle. */}
      {parentId && author ? (
        <AdminAvatar name={author.name} photo={author.avatarUrl} size={24} />
      ) : null}
      <ChatComposer
      // Muda com o autor e com o alvo: o composer devolve o foco ao campo quando isto muda.
      // Sem o autor aqui: ele é o mesmo para as duas caixas, e trocá-lo faria as duas correrem o
      // efeito de foco — a de baixo venceria e roubaria o cursor de quem estava na de cima.
      conversationId={parentId ?? postId}
      // O motivo diz ONDE escolher: numa resposta, o seletor pode estar rolado para fora da vista.
      blockedReason={null}
      maxBody={COMMENT_CONTENT_MAX}
      sending={create.isPending}
      error={sendError && sendError.id === parentId ? sendError.message : null}
      placeholder={nome ? `Responder a ${nome}` : "Escreva um comentário"}
      onSend={({ body }) => enviar(body, parentId, raizId)}
      />
    </>
  );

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
      {/* FORA do ramo carregando/erro/vazio logo abaixo: os três SUBSTITUEM a lista, e dentro deles
          a caixa sumiria justo na hora de escrever o primeiro comentário, ou quando a lista falhou. */}
      {/* Região com nome: o feed tem a própria caixa de publicar logo acima, com o mesmo seletor e
          o mesmo campo "Mensagem". Sem nome, quem navega por leitor de tela acha dois controles
          idênticos e não sabe qual escreve no post e qual comenta. */}
      <section className="adm-com-send adm-com-cs-send" aria-label="Comentar nesta publicação">
        <CommunityAuthorPicker value={author} onChange={setAuthor} />
        {caixa(null)}
      </section>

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
              <CommentRow
                key={comment.id}
                comment={comment}
                postId={postId}
                onRemove={setRemoving}
                respostasAbertas={respostasAbertas}
                aoAlternarRespostas={alternarRespostas}
                respondendo={respondendo}
                aoResponder={(c) => {
                  // Clicar no que já está aberto fecha; clicar noutro move a caixa, levando o erro junto.
                  setSendError(null);
                  setRespondendo((atual) => (atual === c.id ? null : c.id));
                }}
                // O id que vai para a API é o do item clicado; a raiz é onde a resposta aparece.
                caixaDeResposta={(c) => caixa(c.id, c.author.name, c.parent_id ?? c.id)}
              />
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

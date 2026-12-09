import { useMemo, useState, type ReactNode } from "react";
import { CommunityLabelChip } from "./community-label-chip";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";

import {
  AdminAvatar,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminFilterBar,
  inIsland,
  AdminIconButton,
  AdminLink,
  AdminListSkeleton,
  AdminLoadMore,
  AdminRefreshButton,
  AdminSearchInput,
  AdminSection,
  adminToast,
} from "@/components/admin/platform";
import { linkify } from "@/components/chat/linkify";
import { I } from "@/components/prototype/ui";
import { userDetailLink } from "@/components/admin/users/admin-users-links";
import { communityPostKeys, useCommunityPosts, useDeleteCommunityPost } from "@/hooks/use-community-posts";
import { formatDateTime, formatInt, formatRelativeTime } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityPostModeration } from "@/shared/services/community-posts";

import { CommunityComments } from "./community-comments";
import { CommunityComposer } from "./community-composer";
import { VerifiedBadge } from "./verified-badge";

import "@/styles/admin-community.css";

/** `all` = tudo o que os criadores publicam; `none` = só o que está fora de grupos (a API chama de "feed geral"). */
type FeedScope = "all" | "none";

const SCOPE_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "none", label: "Sem grupo" },
] as const;

/** Cor do grupo na API: hex sem `#` (vazio quando o grupo só tem capa). */
function groupDot(color: string): string {
  return /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : "var(--adm-text-muted)";
}

function FeedMedia({ post }: { post: CommunityPostModeration }) {
  // Vídeo tem prioridade sobre imagem: é o que o app mostra quando o post traz os dois.
  const video = getUploadUrl(post.video_url);
  if (video) {
    const poster = getUploadUrl(post.video_thumbnail_url);
    return (
      <video
        className="adm-com-media"
        src={video}
        poster={poster}
        controls
        playsInline
        // A lista pode ter dezenas de vídeos: com capa, nada baixa até o play; sem capa, o primeiro quadro (metadata) é a capa.
        preload={poster ? "none" : "metadata"}
        aria-label="Vídeo da publicação"
      />
    );
  }
  const image = getUploadUrl(post.image_url);
  if (image) return <img className="adm-com-media" src={image} alt="Imagem da publicação" loading="lazy" />;
  return null;
}

/** "12 curtidas" / "1 curtida". */
function countText(count: number, singular: string, plural: string): string {
  return `${formatInt(count)} ${count === 1 ? singular : plural}`;
}

/** Ícone + o texto completo ("12 curtidas"): o número nunca fica sem a palavra que o explica. */
function FeedStat({ icon, text }: { icon: string; text: string }) {
  return (
    <span>
      <I n={icon} cls="sm" />
      {text}
    </span>
  );
}

/**
 * O mesmo número, mas clicável: abre os comentários embaixo da publicação.
 *
 * É botão SEMPRE, inclusive com zero. Já foi o contrário, e com razão: enquanto o painel só lia,
 * abrir o vazio prometia o que não existe. Hoje ele também é onde se comenta, então a publicação
 * sem nenhum comentário é a que mais precisa abrir — era a única em que não dava para escrever.
 */
function FeedCommentsToggle({
  text,
  count,
  open,
  author,
  onToggle,
}: {
  text: string;
  count: number;
  open: boolean;
  author: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="adm-com-stat-btn"
      aria-expanded={open}
      // o botão se repete a cada publicação; o rótulo diz de quem é, como o Remover ao lado.
      // Sem nenhum comentário, "Ver os comentários" seria mentira: ali o botão serve para escrever.
      // Só o rótulo FECHADO muda: aberto, o painel é a área de comentários dos dois jeitos, e
      // "Fechar na publicação de Fulano" não é português.
      aria-label={
        open
          ? `Ocultar os comentários da publicação de ${author}`
          : count === 0
            ? `Comentar na publicação de ${author}`
            : `Ver os comentários da publicação de ${author}`
      }
      onClick={onToggle}
    >
      <I n="msg" cls="sm" />
      {text}
    </button>
  );
}

/**
 * Acima disto o post abre cortado, com "Ver tudo" embaixo. O corte é por caracteres, e não pela altura medida,
 * porque é assim que o projeto decide o que é texto longo (`project-detail-header.tsx`).
 *
 * Contar caracteres não sabe a largura da coluna: 300 é generoso nos 625px do desktop e apertado no celular,
 * onde a coluna fica perto de 245px e 4 linhas comportam umas 140 letras. Por isso o CORTE anda junto do
 * CONTROLE, os dois presos a este mesmo `long`: onde não há "Ver tudo", não há corte, e o post comprido num
 * celular aparece inteiro em vez de truncado sem saída. Numa tela de moderação, texto escondido sem botão é o
 * erro que não pode acontecer; texto comprido demais é só incômodo.
 */
const LONG_POST = 300;

/**
 * Só vira link o id que a ficha aceita. Ela valida com `/^[1-9]\d{0,17}$/` e, fora disso, responde
 * "Usuário não encontrado" — e nome que leva a um beco é pior do que nome sem link. A mesma decisão já é
 * tomada assim no histórico da conta (`admin-user-audit-entry.tsx`), e é dele este `/^\d+$/`.
 *
 * As duas guardas do projeto não são idênticas (esta aceita "0" e "007", a da ficha não). Unificá-las mexeria
 * num arquivo que outras telas usam, o que não cabe nesta mudança.
 */
const USER_ID = /^\d+$/;

function FeedItem({ post, onRemove }: { post: CommunityPostModeration; onRemove: (post: CommunityPostModeration) => void }) {
  const { author, group } = post;
  const [expanded, setExpanded] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const long = post.content.length > LONG_POST || post.content.split("\n").length > 4;
  return (
    <li className="adm-com-item">
      <AdminAvatar name={author.name} photo={author.avatar_url} size={44} />
      <div className="adm-com-body">
        <p className="adm-com-meta">
          {/* O nome leva à ficha: de uma publicação ruim o moderador chega em quem publicou, no histórico e
              na conta — hoje a única saída era apagar o post. O link entra POR DENTRO do `<b>` para o nome
              não mudar de peso. O selo do grupo ao lado já é link, então não é novidade nesta linha. */}
          <b>{USER_ID.test(String(author.id)) ? <AdminLink to={userDetailLink(author.id)} className="adm-com-author">{author.name}</AdminLink> : author.name}</b>
          {author.is_verified ? <VerifiedBadge /> : null}
          {/* A plataforma publicando não pode parecer criador. O selo não separa: gente de verdade
              também o tem. É a mesma etiqueta da aba Equipe, o mesmo desenho na área inteira. */}
          {author.is_persona ? <span className="adm-com-chip">Personagem</span> : null}
          {/* A etiqueta vem depois de "Personagem": aquela diz o que a conta é, esta diz qual
              delas. Mesmo chip do "Moderador", que foi o que o Vinicius pediu. */}
          {author.label ? <CommunityLabelChip label={author.label} /> : null}
          <time dateTime={post.created_at} title={formatDateTime(post.created_at)}>
            {formatRelativeTime(post.created_at)}
          </time>
          {group ? (
            <AdminLink
              to={{ to: "/admin/groups/$groupId", params: { groupId: group.id } }}
              className="adm-com-group"
              title={`Abrir o grupo ${group.name}`}
            >
              <i aria-hidden="true" style={{ background: groupDot(group.color) }} />
              <span>{group.name}</span>
            </AdminLink>
          ) : null}
        </p>
        {post.content ? (
          <>
            {/* Boa parte do feed é divulgação com endereço no meio, e quem modera precisa abrir para decidir.
                O `linkify` é a peça do projeto para isso (a mesma do texto das mensagens do chat): só http(s)
                vira link, `www.` ganha https, qualquer outro esquema continua texto, e abre em outra aba sem
                `opener`. O corte conta linhas renderizadas, então ter âncora dentro não o atrapalha. */}
            <p className={`adm-com-text${long ? " cut" : ""}${expanded ? " open" : ""}`}>{linkify(post.content)}</p>
            {long ? (
              <button
                type="button"
                className="adm-textlink adm-com-text-more"
                // o botão se repete a cada post; o rótulo acessível diz de quem é, como o Remover ao lado faz.
                // Começa pelo texto visível, para quem comanda por voz dizer "Ver tudo" e acertar.
                aria-label={`${expanded ? "Ver menos" : "Ver tudo"} da publicação de ${author.name}`}
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? "Ver menos" : "Ver tudo"}
              </button>
            ) : null}
          </>
        ) : null}
        <FeedMedia post={post} />
        <p className="adm-com-stats">
          <FeedStat icon="heart" text={countText(post.likes_count, "curtida", "curtidas")} />
          {/* Abre SEMPRE, inclusive com zero comentários. Enquanto o painel só lia, texto morto no
              zero fazia sentido: não havia o que mostrar. Agora ele também é onde se escreve, e
              justamente a publicação sem nenhum comentário é a que mais precisa receber o
              primeiro — era a única que não deixava comentar. */}
          <FeedCommentsToggle
            text={countText(post.comments_count, "comentário", "comentários")}
            count={post.comments_count}
            open={showComments}
            author={author.name}
            onToggle={() => setShowComments((v) => !v)}
          />
        </p>
        {showComments ? <CommunityComments postId={post.id} count={post.comments_count} /> : null}
      </div>
      <AdminIconButton
        icon="trash"
        tone="danger"
        label={`Remover a publicação de ${author.name}`}
        onClick={() => onRemove(post)}
      />
    </li>
  );
}

/** A mesma publicação pode vir em duas páginas quando o cursor se move (alguém publica ou remove no meio). */
function uniqueById(posts: CommunityPostModeration[]): CommunityPostModeration[] {
  const seen = new Set<string>();
  return posts.filter((post) => (seen.has(post.id) ? false : (seen.add(post.id), true)));
}

/**
 * Feed da Comunidade: tudo o que os criadores publicam no app, dentro e fora de grupos, do mais recente para o
 * mais antigo. Dá para buscar pelo texto, ficar só com o que não está em grupo (que nenhum grupo modera) e remover
 * qualquer publicação. É o mesmo "Para você" que os criadores veem na aba Comunidade do app.
 */
export function CommunityFeed({ tools }: { tools?: HTMLElement | null } = {}) {
  const [scope, setScope] = useState<FeedScope>("all");
  const [search, setSearch] = useState("");
  const [removing, setRemoving] = useState<CommunityPostModeration | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const refreshing = useIsFetching({ queryKey: communityPostKeys.all }) > 0;

  const query = useCommunityPosts({ group: scope, search });
  const remove = useDeleteCommunityPost();
  const posts = useMemo(() => uniqueById(query.data?.pages.flatMap((page) => page.items) ?? []), [query.data]);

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
      adminToast.success("Publicação removida");
      setRemoving(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Não foi possível remover a publicação.");
    }
  };

  const clearSearch = () => setSearch("");

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <div className="adm-com-skel">
        <AdminListSkeleton variant="timeline" rows={4} ariaLabel="Carregando publicações…" />
      </div>
    );
  } else if (query.isError) {
    body = (
      <AdminErrorState
        compact
        title="Não foi possível carregar o feed"
        message={query.error instanceof Error ? query.error.message : undefined}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
      />
    );
  } else if (posts.length === 0) {
    body = search ? (
      <AdminEmptyState
        compact
        icon="search"
        title="Nenhuma publicação encontrada"
        description={`Nada no texto das publicações com “${search}”.`}
        action={
          <button type="button" className="btn out adm-btn-sm" onClick={clearSearch}>
            Limpar busca
          </button>
        }
      />
    ) : (
      <AdminEmptyState
        compact
        icon="file"
        title={scope === "none" ? "Nenhuma publicação fora de grupos" : "Nenhuma publicação ainda"}
        description="O que os criadores publicarem no app aparece aqui."
      />
    );
  } else {
    body = (
      <>
        <ul className="adm-com-list" aria-busy={query.isPlaceholderData ? true : undefined}>
          {posts.map((post) => (
            <FeedItem key={post.id} post={post} onRemove={setRemoving} />
          ))}
        </ul>
        <div className="adm-com-more">
          <AdminLoadMore
            loaded={posts.length}
            hasMore={!!query.hasNextPage}
            loading={query.isFetchingNextPage}
            onLoadMore={() => void query.fetchNextPage()}
            noun={{ singular: "publicação", plural: "publicações", feminine: true }}
          />
        </div>
      </>
    );
  }

  return (
    <div className="adm-com-stack">
      {inIsland(tools, (
      <AdminFilterBar
        // A origem (Todas, Sem grupo) mora no painel do ícone de filtro, como os estados das outras telas.
        filters={[{ kind: "select", key: "scope", label: "Origem das publicações", options: SCOPE_OPTIONS, defaultValue: "all" }]}
        values={{ scope }}
        onChange={(patch) => {
          if (patch.scope !== undefined) setScope(patch.scope as FeedScope);
        }}
        onClear={() => setScope("all")}
        search={
          <AdminSearchInput
            value={search}
            onSearch={setSearch}
            placeholder="Buscar no texto das publicações"
            label="Buscar publicações"
          />
        }
        searchLabel="Buscar publicações"
        compact
        trailing={
          <AdminRefreshButton
            iconOnly
            loading={refreshing}
            onClick={() => void queryClient.invalidateQueries({ queryKey: communityPostKeys.all })}
          />
        }
      />
      ))}

      {/* Escrever vem ANTES de ler: a caixa fica no topo, à vista, e o feed continua abaixo na ordem
          de sempre — a mais nova primeiro. Não é uma conversa de mão dupla, é a plataforma falando
          para a comunidade, então nada de rolo invertido nem de campo colado no rodapé. */}
      <CommunityComposer />

      <AdminSection flush>{body}</AdminSection>

      <AdminConfirmDialog
        open={removing !== null}
        tone="danger"
        eyebrow={removing ? `Publicação de ${removing.author.name}` : undefined}
        title="Remover esta publicação?"
        description="A publicação deixa de aparecer no app para todos os criadores. Esta ação não pode ser desfeita."
        reason={false}
        confirmLabel="Remover"
        pending={remove.isPending}
        pendingLabel="Removendo…"
        error={removeError}
        onConfirm={() => void confirmRemove()}
        onClose={closeRemove}
      >
        {removing?.content ? <blockquote className="adm-com-quote">{removing.content}</blockquote> : null}
      </AdminConfirmDialog>
    </div>
  );
}

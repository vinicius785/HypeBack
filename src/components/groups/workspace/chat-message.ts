import type { CampaignGroupPost } from "@/shared/services/campaign-groups";
import type { GroupChatMessage } from "@/shared/services/groups";

/**
 * Mensagem do chat de um grupo, no formato único que a tela mostra. Os grupos de campanha (marca) e os do Admin recebem
 * formatos diferentes da API; cada lado converte para este e a conversa é a mesma peça nos dois.
 */
export interface ChatMessage {
  id: string;
  text: string;
  createdAt: string;
  author: { name: string; avatarUrl?: string | null };
  imageUrl: string | null;
  videoUrl: string | null;
  videoPosterUrl: string | null;
  /** PDFs. */
  documents: string[];
  /** Mensagem de quem está logado: vai do lado direito com "Você". */
  mine: boolean;
}

/** Mensagem do grupo de campanha (`/campaigns/:id/community-groups/:groupId/messages`). */
export function fromCampaignPost(post: CampaignGroupPost, mine: boolean): ChatMessage {
  return {
    id: post.id,
    text: post.content,
    createdAt: post.created_at,
    author: { name: post.author_name || "Participante" },
    imageUrl: post.image_url ?? null,
    videoUrl: null,
    videoPosterUrl: null,
    documents: post.attachments,
    mine,
  };
}

/** Mensagem do grupo do Admin (`/admin/community/groups/:id/messages`). */
export function fromAdminMessage(message: GroupChatMessage, mine: boolean): ChatMessage {
  return {
    id: message.id,
    text: message.text,
    createdAt: message.created_at,
    author: { name: message.author?.name || "Participante", avatarUrl: message.author?.avatar_url ?? null },
    imageUrl: message.image_url,
    videoUrl: message.video_url,
    videoPosterUrl: message.video_thumbnail_url,
    documents: (message.attachments ?? []).map((a) => (typeof a === "string" ? a : (a?.url ?? ""))).filter(Boolean),
    mine,
  };
}

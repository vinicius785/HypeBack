import { ROUTE_MISSING } from "@/lib/admin/labels";
import { useState } from "react";

import { ChatComposer } from "@/components/chat/composer";
import { adminToast } from "@/components/admin/platform/admin-toast";
import { useCreateCommunityPost } from "@/hooks/use-community-posts";
import { POST_CONTENT_MAX } from "@/shared/services/community-posts";
import { uploadCommunityImage, uploadCommunityVideo } from "@/shared/services/groups";
import type { TeamChatAttachment } from "@/shared/services/team-chat";

import { CommunityAuthorPicker, type AuthorOption } from "./community-author-picker";
import { PersonaDialog } from "./persona-dialog";

/** Os limites são os mesmos do upload da Comunidade (a API recusa acima disso). */
const IMAGE_MAX_MB = 5;
const VIDEO_MAX_MB = 100;

function sizeError(file: File) {
  const video = file.type.startsWith("video/");
  const limit = video ? VIDEO_MAX_MB : IMAGE_MAX_MB;
  if (file.size <= limit * 1024 * 1024) return null;
  // Barrado aqui e não no servidor: subir 100 MB para ouvir "não" é cruel com quem está num 4G.
  return `${video ? "O vídeo" : "A imagem"} passa de ${limit} MB.`;
}

function publishError(err: unknown) {
  const code = err instanceof Error ? (err as { code?: string }).code : undefined;
  if (code === "author_not_official") return "Essa conta perdeu o selo de conta oficial. Escolha outra.";
  if (code === "group_not_found") return "Esse grupo não existe mais.";
  // Mesma razão do personagem: 404 é rota que o servidor ainda não tem.
  if (err instanceof Error && (err as { status?: number }).status === 404) return ROUTE_MISSING;
  return err instanceof Error ? err.message : "Não foi possível publicar. Tente novamente.";
}

/**
 * Escrever no feed é escrever uma mensagem, então é o composer do projeto — o mesmo do Atendimento,
 * do team-chat, da franquia e dos criadores — e não um formulário em diálogo.
 *
 * O que ele NÃO tem, e por isso mora aqui: de quem sai a mensagem. Nas outras conversas quem escreve
 * é quem está logado; aqui a plataforma fala por uma conta oficial, e essa escolha é obrigatória.
 * Fica como um ROSTO à esquerda do campo — um círculo traçado enquanto ninguém escolheu —, porque
 * escolher de quem a plataforma fala é escolher uma cara, e lista de nome não mostra cara.
 *
 * A caixa fica no TOPO do feed, antes das publicações: escrever vem antes de ler, e as publicações
 * seguem na ordem de sempre, a mais nova primeiro.
 */
export function CommunityComposer() {
  const [author, setAuthor] = useState<AuthorOption | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const publish = useCreateCommunityPost();

  /** O composer guarda anexos genéricos; a API da comunidade quer um endereço de imagem e um de vídeo. */
  const upload = async (file: File): Promise<TeamChatAttachment> => {
    const tooBig = sizeError(file);
    if (tooBig) throw new Error(tooBig);
    const { url } = file.type.startsWith("video/") ? await uploadCommunityVideo(file) : await uploadCommunityImage(file);
    return { url, name: file.name, mime_type: file.type, size: file.size };
  };

  const onSend = ({ body, attachments }: { body: string; attachments: TeamChatAttachment[] }) => {
    if (!author) {
      setError("Escolha de qual conta oficial a publicação sai.");
      return;
    }
    const images = attachments.filter((a) => a.mime_type.startsWith("image/"));
    const videos = attachments.filter((a) => a.mime_type.startsWith("video/"));
    // A API aceita UMA imagem e UM vídeo. Dizer isso agora é melhor que publicar só o primeiro em silêncio.
    if (images.length > 1 || videos.length > 1) {
      setError("Dá para enviar uma imagem e um vídeo por publicação.");
      return;
    }
    setError(null);
    publish.mutate(
      {
        content: body,
        authorId: Number(author.id),
        imageUrl: images[0]?.url ?? null,
        videoUrl: videos[0]?.url ?? null,
      },
      {
        onSuccess: () => adminToast.success("Publicado no feed"),
        onError: (err) => setError(publishError(err)),
      },
    );
  };

  return (
    <div className="adm-com-send">
      <CommunityAuthorPicker value={author} onChange={setAuthor} onCreate={() => setCreating(true)} />
      <ChatComposer
        // Muda com o autor: trocar de quem fala devolve o foco ao campo, como trocar de conversa.
        conversationId={author ? `feed-${author.id}` : "feed"}
        blockedReason={null}
        maxBody={POST_CONTENT_MAX}
        sending={publish.isPending}
        error={error}
        placeholder={author ? `Escreva como ${author.name}` : "Escreva para a comunidade"}
        upload={upload}
        onSend={onSend}
      />

      {/* Criar personagem daqui já o deixa escolhido: quem veio criar veio para publicar como ele. */}
      {creating ? (
        <PersonaDialog
          onClose={() => setCreating(false)}
          onCreated={(member) =>
            setAuthor({
              id: member.id,
              name: member.name,
              username: member.username,
              avatarUrl: member.avatar_url,
              isPersona: true,
            })
          }
        />
      ) : null}
    </div>
  );
}

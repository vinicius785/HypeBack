/** Aulas e inspirações da aba "Conteúdos" do app (`/admin/community/lessons` e `/admin/community/inspirations`). */

/**
 * Audiência de um conteúdo. `plays_count` são REPRODUÇÕES (o servidor junta as de uma mesma pessoa dentro de
 * 5 minutos); `viewers_count` são PESSOAS distintas. São duas contagens diferentes: nunca chamar as duas de
 * "visualizações".
 */
export interface CommunityAudience {
  plays_count: number;
  viewers_count: number;
}

/** Quantos chegaram a cada pedaço do vídeo. */
export interface CommunityRetention {
  started: number;
  reached_25: number;
  reached_50: number;
  reached_75: number;
  reached_95: number;
  /** Média de quanto assistiram, em pontos percentuais. `null` quando ninguém começou — nunca 0. */
  average_percent: number | null;
}

export interface CommunityLessonAudience extends CommunityAudience {
  retention: CommunityRetention;
}

/**
 * O `meta` das listas de conteúdo. `measuring_since` é o dia em que a medição começou: NADA é retroativo, então
 * zero em audiência quer dizer "zero medido desde esta data", e não "ninguém assistiu".
 */
export interface CommunityContentMeta {
  measuring_since: string | null;
}

export interface CommunityLesson {
  id: string;
  title: string;
  description: string | null;
  /** Capa 16:9. */
  thumbnail_url: string | null;
  video_url: string;
  /** 0 = aula livre. */
  points_cost: number;
  duration_seconds: number | null;
  category: string | null;
  /** Usuário que dá a aula; vazio = aula da plataforma. */
  instructor_id: string | number | null;
  /**
   * Quantas pessoas já desbloquearam. Só vem em aula PAGA: aula livre nunca grava desbloqueio (não há o que
   * cobrar), então o campo fica AUSENTE — e ausente quer dizer "não se aplica", nunca "zero".
   */
  unlocks_count?: number;
  /** Audiência medida a partir de `measuring_since`. Ausente enquanto o servidor não publica a medição. */
  audience?: CommunityLessonAudience;
  created_at: string;
}

export interface CommunityLessonBody {
  title: string;
  video_url: string;
  thumbnail_url?: string | null;
  description?: string | null;
  points_cost?: number;
  duration_seconds?: number | null;
  category?: string | null;
  instructor_id?: string | null;
}

export interface CommunityInspiration {
  id: string;
  title: string;
  /** Foto, ou poster quando há vídeo. */
  image_url: string;
  /** Reel vertical 9:16 (1080x1920). */
  video_url: string | null;
  author_id: string | number | null;
  /** Nome da marca quando não há autor. */
  source: string | null;
  /**
   * Audiência medida a partir de `measuring_since`. SEM retenção, de propósito: inspiração pode ser foto, e
   * "assistiu 50%" de uma foto não quer dizer nada.
   */
  audience?: CommunityAudience;
  created_at?: string;
}

export interface CommunityInspirationBody {
  title: string;
  image_url: string;
  video_url?: string | null;
  author_id?: string | null;
  source?: string | null;
}

export const LESSON_TITLE_MAX = 150;
export const LESSON_DESCRIPTION_MAX = 4000;
export const LESSON_CATEGORY_MAX = 60;
export const LESSON_POINTS_MAX = 1_000_000;

/**
 * Playlist de aulas: a trilha montada no Backoffice. A MESMA aula pode estar em várias playlists, e a ordem dela
 * mora na ligação, não na aula — mudar a ordem numa playlist não mexe nas outras.
 *
 * `id` é o `public_id` (uuid) da API, nunca o número interno: é ele que vai em toda rota.
 */
export interface CommunityPlaylist {
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  /** Ordem na fileira. Empate é desempatado pelo id, no servidor. */
  position: number;
  /** `false` = montada, mas fora do app. Continua aparecendo aqui: quem arquiva precisa achar para voltar. */
  active: boolean;
  /** Vem sempre, 0 inclusive. */
  lessons_count: number;
  created_at: string;
  updated_at: string;
}

/** O que se manda ao criar ou editar. Editar aceita um pedaço: o que não vai, não muda. */
export interface CommunityPlaylistBody {
  title: string;
  description?: string | null;
  cover_url?: string | null;
  position?: number;
  active?: boolean;
}

/** Limites do contrato (`community-playlist.dto.ts` da API). A descrição é a mesma da aula. */
export const PLAYLIST_TITLE_MAX = 150;
export const PLAYLIST_DESCRIPTION_MAX = LESSON_DESCRIPTION_MAX;

/**
 * Aula dentro de uma playlist: a aula como o Admin já a conhece, mais a POSIÇÃO, que mora na ligação e não na
 * aula — a mesma aula tem posições diferentes em playlists diferentes.
 *
 * Audiência e `unlocks_count` não vêm nesta rota (custariam três consultas por abertura): a trilha mostra capa,
 * título e ordem. Para os números, a aba Aulas.
 */
export interface CommunityPlaylistLesson extends CommunityLesson {
  position: number;
}

/** O `meta` da trilha. `total` é quantas aulas a playlist tem, já sem as excluídas. */
export interface CommunityPlaylistLessonsMeta {
  playlist_id: string;
  total: number;
}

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

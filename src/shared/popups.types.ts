/** Pop-ups de abertura do app (`/admin/popups`). Contrato: `docs/prompt-popup-painel.md` da API. */

export type PopupStatus = "scheduled" | "live" | "expired";
/** Moldura do pop-up no app: `card` monta o cartão; `art` é a imagem ocupando tudo. */
export type PopupLayout = "card" | "art";
export type PopupAudience = "all" | "campaign";

/** Mesmo contrato de destino das notificações. */
export interface PopupTarget {
  version: 1;
  screen: string;
  url?: string;
  [idField: string]: unknown;
}

export interface Popup {
  id: string;
  title: string;
  body: string | null;
  image_url: string | null;
  /**
   * Opcionais porque o servidor pode ser anterior a eles: enquanto a API não tiver os campos, não
   * vêm na resposta, e o painel trata a falta como "modo montado, cores do app".
   */
  image_alt?: string | null;
  layout?: PopupLayout;
  theme: string;
  icon: string | null;
  button_label: string | null;
  target: PopupTarget | null;
  audience: PopupAudience;
  campaign_id: string | null;
  priority: number;
  /** `#rrggbb` do botão; `null` = o app usa a cor dele. Idem o texto. */
  button_color?: string | null;
  button_text_color?: string | null;
  /** Hype Points dados a quem toca no botão (1 vez por pessoa); `null` = sem prêmio. */
  reward_points?: number | null;
  /** Texto do selo; vazio, o app mostra "+N Hype Points". */
  reward_label?: string | null;
  /** ISO UTC. */
  starts_at: string;
  /** ISO UTC; a API põe início + 24h (não há campo de fim). */
  expires_at: string;
  status: PopupStatus;
  views: number;
  clicks: number;
  dismissals: number;
  created_at: string;
}

/** `GET /admin/popups/options`: nada disso fica fixo no painel. */
export interface PopupOptions {
  themes: string[];
  /** Molduras aceitas pela API; o painel não guarda lista própria. */
  layouts?: PopupLayout[];
  icons: string[];
  screens_without_id: string[];
  screens_with_id: Array<{ screen: string; id_field: string }>;
  external_url_hosts: string[];
  /** Faixa do prêmio em Hype Points. */
  reward_points?: { min: number; max: number };
}

/** Corpo do POST/PATCH. No PATCH, `null` tira ícone, imagem ou botão. */
export interface PopupBody {
  title?: string;
  body?: string | null;
  image_url?: string | null;
  image_alt?: string | null;
  layout?: PopupLayout;
  theme?: string;
  icon?: string | null;
  button_label?: string | null;
  target?: PopupTarget | null;
  audience?: PopupAudience;
  campaign_id?: string | null;
  priority?: number;
  button_color?: string | null;
  button_text_color?: string | null;
  reward_points?: number | null;
  reward_label?: string | null;
  starts_at?: string;
}

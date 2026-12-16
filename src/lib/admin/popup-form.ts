import { TARGET_SCREENS_PLAIN, TARGET_SCREENS_WITH_ID } from "@/lib/admin/notification-target";
import { hexColorError, normalizeHex } from "@/lib/admin/popup-colors";
import type { Popup, PopupBody, PopupLayout, PopupOptions, PopupStatus, PopupTarget } from "@/shared/popups.types";

/** O painel é mais curto que a API (80 e 400): pop-up é um aviso rápido, e texto longo quebra o cartão no app. */
export const POPUP_TITLE_MAX = 40;
export const POPUP_BODY_MAX = 140;
export const POPUP_BUTTON_MAX = 30;
export const POPUP_REWARD_LABEL_MAX = 30;
/** O mesmo teto da coluna e do DTO: o contador do painel não pode prometer o que o servidor recusa. */
export const POPUP_IMAGE_ALT_MAX = 200;
/** Só vale se `/options` não trouxer a faixa do prêmio. */
export const POPUP_REWARD_FALLBACK = { min: 1, max: 100 } as const;

/** A faixa de Hype Points vem da API; nada fica fixo além de um reserva. */
export function rewardRange(options: PopupOptions | undefined): { min: number; max: number } {
  return options?.reward_points ?? POPUP_REWARD_FALLBACK;
}

/** Texto que o app mostra no selo: o escolhido, ou "+N Hype Points". */
export function rewardBadge(points: number | string, label: string): string {
  return label.trim() || `+${Number(points)} Hype Points`;
}
export const POPUP_PRIORITY_MAX = 100;

/** Prioridade em três níveis na tela; a API guarda um número de 0 a 100 (maior aparece primeiro). */
export const PRIORITY_LEVELS = [
  { key: "low", label: "Baixa", value: 10, hint: "Aparece depois dos outros pop-ups do dia." },
  { key: "normal", label: "Normal", value: 50, hint: "A ordem comum, sem passar na frente de ninguém." },
  { key: "high", label: "Alta", value: 90, hint: "Aparece primeiro quando houver mais de um válido no dia." },
] as const;
export type PriorityKey = (typeof PRIORITY_LEVELS)[number]["key"];

/** Em qual nível cai um número guardado na API (faixas de 0–33, 34–66 e 67–100). */
export function priorityLevel(value: number | string): (typeof PRIORITY_LEVELS)[number] {
  const n = Number(value);
  return n < 34 ? PRIORITY_LEVELS[0] : n <= 66 ? PRIORITY_LEVELS[1] : PRIORITY_LEVELS[2];
}
export const EXTERNAL_URL = "external_url";

/**
 * Regra da imagem, por modo. A imagem preenche o quadro do app, então proporção errada seria cortada.
 *
 * - **Montado**: a faixa do cartão é 16:9 (o app desenha 46% da altura de um cartão 5:4, ~1,74:1).
 * - **Arte**: a imagem É o pop-up, no formato do cartão inteiro, 4:5 em pé.
 *
 * **A API NÃO confere dimensão nem proporção** — só se a URL é válida. Então esta é a única barreira
 * que existe: imagem torta que passe daqui chega torta no app e ninguém mais barra.
 */
export const POPUP_IMAGE = { ratio: 16 / 9, tolerance: 0.02, minWidth: 960, idealLabel: "1600 × 900 px" } as const;
export const POPUP_IMAGE_ART = { ratio: 4 / 5, tolerance: 0.02, minWidth: 1080, idealLabel: "1080 × 1350 px" } as const;

/** A regra que vale para um modo. */
export function imageRuleFor(layout: PopupLayout): typeof POPUP_IMAGE | typeof POPUP_IMAGE_ART {
  return layout === "art" ? POPUP_IMAGE_ART : POPUP_IMAGE;
}

/** Quanto o app reserva nas bordas da arte para o botão e o X; quem põe texto aí vê o texto coberto. */
export const POPUP_ART_SAFE_PX = 24;

export const POPUP_IMAGE_HINT = `Proporção 16:9, mínimo ${POPUP_IMAGE.minWidth} × ${Math.round(POPUP_IMAGE.minWidth / POPUP_IMAGE.ratio)} px (ideal ${POPUP_IMAGE.idealLabel}). Em outra proporção o app cortaria a imagem. JPG, PNG ou WebP, até 5 MB.`;
export const POPUP_IMAGE_ART_HINT = `Proporção 4:5 em pé, mínimo ${POPUP_IMAGE_ART.minWidth} × ${Math.round(POPUP_IMAGE_ART.minWidth / POPUP_IMAGE_ART.ratio)} px (ideal ${POPUP_IMAGE_ART.idealLabel}). Deixe ${POPUP_ART_SAFE_PX} px livres nas bordas: é onde o app põe o botão e o X. JPG, PNG ou WebP, até 5 MB.`;

export function imageHintFor(layout: PopupLayout): string {
  return layout === "art" ? POPUP_IMAGE_ART_HINT : POPUP_IMAGE_HINT;
}

/** Motivo da recusa de uma imagem com estas dimensões, ou `null` se serve. */
export function imageDimensionError(width: number, height: number, layout: PopupLayout = "card"): string | null {
  if (!width || !height) return "Não foi possível ler as dimensões da imagem.";
  const rule = imageRuleFor(layout);
  const nome = layout === "art" ? "4:5" : "16:9";
  if (Math.abs(width / height - rule.ratio) / rule.ratio > rule.tolerance) {
    return `A imagem tem ${width} × ${height} px (${(width / height).toFixed(2)}:1). Use proporção ${nome}, como ${rule.idealLabel}, para o app não cortar.`;
  }
  if (width < rule.minWidth) return `A imagem é pequena (${width} px de largura). Use pelo menos ${rule.minWidth} px, ideal ${rule.idealLabel}.`;
  return null;
}

/** O conferidor que o campo de upload recebe, já preso ao modo escolhido. */
export function popupImageValidator(layout: PopupLayout): (file: File) => Promise<string | null> {
  return (file) => validatePopupImage(file, layout);
}

/** Lê as dimensões do arquivo no navegador e aplica a regra, antes de enviar. */
export async function validatePopupImage(file: File, layout: PopupLayout = "card"): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const size = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ w: image.naturalWidth, h: image.naturalHeight });
      image.onerror = () => reject(new Error("imagem ilegível"));
      image.src = url;
    });
    return imageDimensionError(size.w, size.h, layout);
  } catch {
    return "Não foi possível ler a imagem. Use JPG, PNG ou WebP.";
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Brasília não tem horário de verão desde 2019: o deslocamento é fixo. */
const SAO_PAULO_OFFSET = "-03:00";
const DAY_MS = 24 * 60 * 60 * 1000;

export const POPUP_STATUS_LABEL: Record<PopupStatus, string> = { scheduled: "Agendado", live: "No ar", expired: "Expirado" };

/** Nomes das telas para quem usa o painel; o que a API manda (e não está aqui) vira texto legível. */
const EXTRA_SCREEN_LABEL: Record<string, string> = { agency_chat: "Chat da agência", campaign_detail: "Detalhe da campanha" };
const ID_FIELD_LABEL: Record<string, string> = { campaign_id: "Campanha", group_id: "Id do grupo", post_id: "Id da publicação" };

function humanize(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : value;
}

export function screenLabel(screen: string): string {
  return (
    TARGET_SCREENS_PLAIN.find((item) => item.value === screen)?.label ??
    TARGET_SCREENS_WITH_ID.find((item) => item.value === screen)?.label ??
    EXTRA_SCREEN_LABEL[screen] ??
    humanize(screen)
  );
}

export function idFieldLabel(idField: string): string {
  return ID_FIELD_LABEL[idField] ?? "Id";
}

export function themeLabel(theme: string): string {
  return theme === "dark" ? "Preto" : theme === "light" ? "Branco" : humanize(theme);
}

export interface PopupDraft {
  title: string;
  body: string;
  /** Moldura: "card" monta o cartão, "art" é a imagem ocupando tudo. */
  layout: PopupLayout;
  imageUrl: string;
  /** Descrição da imagem; obrigatória no modo arte. */
  imageAlt: string;
  theme: string;
  /** "" = sem ícone. */
  icon: string;
  buttonLabel: string;
  /** "" = sem destino; `external_url` = link; senão o nome da tela. */
  screen: string;
  targetId: string;
  url: string;
  audience: "all" | "campaign";
  campaignId: string;
  priority: string;
  /** Hype Points ao tocar no botão; "" = sem prêmio. */
  rewardPoints: string;
  rewardLabel: string;
  /** `#rrggbb` ou ""; vazio = o app usa a cor dele. */
  buttonColor: string;
  buttonTextColor: string;
  /** `YYYY-MM-DDTHH:mm`, horário de Brasília. Vazio = agora. */
  startsAt: string;
}

export const EMPTY_POPUP_DRAFT: PopupDraft = {
  title: "",
  body: "",
  layout: "card",
  imageUrl: "",
  imageAlt: "",
  theme: "light",
  icon: "",
  buttonLabel: "",
  screen: "",
  targetId: "",
  url: "",
  audience: "all",
  campaignId: "",
  priority: "50",
  rewardPoints: "",
  rewardLabel: "",
  buttonColor: "",
  buttonTextColor: "",
  startsAt: "",
};

/** ISO UTC → valor do campo de data e hora, no horário de Brasília. */
export function toInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return parts.replace(" ", "T");
}

/** Valor do campo (Brasília) → ISO UTC; vazio ou inválido vira `null`. */
export function fromInputValue(value: string): string | null {
  if (!value) return null;
  const date = new Date(`${value}:00${SAO_PAULO_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Quando o pop-up deixa de valer: início (ou agora) + 1 dia. A API é quem define; aqui só se mostra. */
export function validUntil(startsAt: string, now: number = Date.now()): Date {
  const iso = fromInputValue(startsAt);
  return new Date((iso ? new Date(iso).getTime() : now) + DAY_MS);
}

export function draftFromPopup(popup: Popup, options: { keepStart: boolean }): PopupDraft {
  const target = popup.target;
  const base: PopupDraft = {
    ...EMPTY_POPUP_DRAFT,
    title: popup.title,
    body: popup.body ?? "",
    layout: popup.layout ?? "card",
    imageUrl: popup.image_url ?? "",
    imageAlt: popup.image_alt ?? "",
    theme: popup.theme,
    icon: popup.icon ?? "",
    buttonLabel: popup.button_label ?? "",
    audience: popup.audience,
    campaignId: popup.campaign_id ?? "",
    priority: String(popup.priority),
    rewardPoints: popup.reward_points ? String(popup.reward_points) : "",
    rewardLabel: popup.reward_points ? (popup.reward_label ?? "") : "",
    buttonColor: popup.button_color ?? "",
    buttonTextColor: popup.button_text_color ?? "",
    startsAt: options.keepStart ? toInputValue(popup.starts_at) : "",
  };
  if (!target) return base;
  if (target.screen === EXTERNAL_URL) return { ...base, screen: EXTERNAL_URL, url: typeof target.url === "string" ? target.url : "" };
  const idEntry = Object.entries(target).find(([key, value]) => key.endsWith("_id") && typeof value === "string");
  return { ...base, screen: target.screen, targetId: idEntry ? String(idEntry[1]) : "" };
}

/** Qual campo guarda o id de uma tela, segundo as opções da API. */
export function idFieldOf(screen: string, options: PopupOptions | undefined): string | null {
  return options?.screens_with_id.find((item) => item.screen === screen)?.id_field ?? null;
}

export function buildTarget(draft: PopupDraft, options: PopupOptions | undefined): PopupTarget | null {
  if (!draft.screen) return null;
  if (draft.screen === EXTERNAL_URL) return { version: 1, screen: EXTERNAL_URL, url: draft.url.trim() };
  const idField = idFieldOf(draft.screen, options);
  return idField ? { version: 1, screen: draft.screen, [idField]: draft.targetId.trim() } : { version: 1, screen: draft.screen };
}

/** O servidor conhece moldura e cores? É `/options` quem diz, trazendo `layouts`. */
export function aceitaModo(options: PopupOptions | undefined): boolean {
  return !!options?.layouts;
}

/**
 * A moldura que vale DE FATO: a escolhida, se o servidor a aceita; senão, a de sempre.
 *
 * Decidir isto num lugar só é o que impede a tela de se contradizer — rótulo de um modo com dica
 * de outro, ou um pop-up guardado em arte abrindo num servidor que não oferece arte e deixando a
 * pessoa sem controle para sair dele.
 */
export function modoValido(draft: PopupDraft, options: PopupOptions | undefined): PopupLayout {
  return options?.layouts?.includes(draft.layout) ? draft.layout : "card";
}

/** Tem botão? Texto E destino — um sem o outro não vira botão nenhum no app. */
export function popupHasButton(draft: PopupDraft): boolean {
  return !!draft.buttonLabel.trim() && !!draft.screen;
}

export type PopupField = "title" | "body" | "imageUrl" | "imageAlt" | "buttonColor" | "buttonTextColor" | "buttonLabel" | "screen" | "targetId" | "url" | "campaignId" | "priority" | "rewardPoints" | "rewardLabel" | "startsAt";

/** O que a API recusaria, dito antes de enviar (a mensagem da API continua valendo para o resto). */
export function popupDraftErrors(draft: PopupDraft, options: PopupOptions | undefined): Partial<Record<PopupField, string>> {
  const errors: Partial<Record<PopupField, string>> = {};
  const title = draft.title.trim();
  if (!title) errors.title = "Informe o título.";
  else if (title.length > POPUP_TITLE_MAX) errors.title = `No máximo ${POPUP_TITLE_MAX} caracteres.`;
  if (draft.body.length > POPUP_BODY_MAX) errors.body = `No máximo ${POPUP_BODY_MAX} caracteres.`;

  // Só se cobra o que o servidor vai receber: com servidor antigo (sem `layouts`) estes campos nem
  // aparecem na tela nem vão no envio, então barrar a pessoa por causa deles seria barrá-la por um
  // dado descartado.
  if (aceitaModo(options)) {
    const arte = modoValido(draft, options) === "art";
    // No modo arte a imagem É o pop-up: sem ela não há o que mostrar, e sem a descrição dela quem
    // usa leitor de tela não recebe nada. A API recusa as duas; aqui a pessoa descobre antes.
    if (arte && !draft.imageUrl) errors.imageUrl = "No modo arte a imagem é obrigatória: ela é o pop-up inteiro.";
    const alt = draft.imageAlt.trim();
    if (arte && !alt) errors.imageAlt = "Descreva a imagem: no modo arte é o único texto que chega a quem usa leitor de tela.";
    else if (alt.length > POPUP_IMAGE_ALT_MAX) errors.imageAlt = `No máximo ${POPUP_IMAGE_ALT_MAX} caracteres.`;

    const corFundo = hexColorError(draft.buttonColor);
    if (corFundo) errors.buttonColor = corFundo;
    const corTexto = hexColorError(draft.buttonTextColor);
    if (corTexto) errors.buttonTextColor = corTexto;
    // Cor é cor DE BOTÃO. Barrar e explicar, como o prêmio faz logo abaixo — descartar calado
    // seria tirar da pessoa uma escolha que ela ainda vê marcada na tela.
    if (!corFundo && !corTexto && (draft.buttonColor || draft.buttonTextColor) && !popupHasButton(draft)) {
      errors.buttonColor = "A cor só vale com botão e página de destino. Preencha o botão, ou volte para a cor do app.";
    }
  }

  const label = draft.buttonLabel.trim();
  if (label.length > POPUP_BUTTON_MAX) errors.buttonLabel = `No máximo ${POPUP_BUTTON_MAX} caracteres.`;
  else if (draft.screen && !label) errors.buttonLabel = "Escreva o texto do botão: ele anda junto com a página de destino.";
  else if (label && !draft.screen) errors.screen = "Escolha para qual página o botão vai.";

  if (draft.screen === EXTERNAL_URL) {
    const hosts = options?.external_url_hosts ?? [];
    try {
      const url = new URL(draft.url.trim());
      if (url.protocol !== "https:") errors.url = "Só links https são aceitos.";
      else if (hosts.length > 0 && !hosts.includes(url.hostname.toLowerCase())) errors.url = `Só links de ${hosts.join(", ")}.`;
    } catch {
      errors.url = "Link inválido. Use https://… completo.";
    }
  } else if (draft.screen && idFieldOf(draft.screen, options) && !draft.targetId.trim()) {
    errors.targetId = "Escolha o item.";
  }

  if (draft.audience === "campaign" && !draft.campaignId) errors.campaignId = "Escolha a campanha.";

  const priority = Number(draft.priority);
  if (!/^\d+$/.test(draft.priority.trim()) || priority > POPUP_PRIORITY_MAX) errors.priority = `Um número de 0 a ${POPUP_PRIORITY_MAX}.`;

  const points = draft.rewardPoints.trim();
  if (points) {
    const { min, max } = rewardRange(options);
    if (!/^\d+$/.test(points) || Number(points) < min || Number(points) > max) errors.rewardPoints = `Um número inteiro de ${min} a ${max}.`;
    else if (!draft.screen || !label) errors.rewardPoints = "O prêmio só vale com botão e página de destino. Preencha o botão, ou deixe os pontos em branco.";
  }
  if (draft.rewardLabel.trim().length > POPUP_REWARD_LABEL_MAX) errors.rewardLabel = `No máximo ${POPUP_REWARD_LABEL_MAX} caracteres.`;

  if (draft.startsAt && !fromInputValue(draft.startsAt)) errors.startsAt = "Data inválida.";
  return errors;
}

/**
 * Corpo do envio. Na edição os campos opcionais vão como `null` quando esvaziados (é assim que a API os tira); na criação
 * o que está vazio nem vai.
 */
export function buildPopupBody(draft: PopupDraft, options: PopupOptions | undefined, mode: "create" | "edit"): PopupBody {
  const edit = mode === "edit";
  // A API só ganhou moldura e cores agora. Enquanto `/options` não trouxer `layouts`, o servidor é
  // antigo e não conhece os quatro campos: mandá-los faria o cadastro inteiro falhar por um campo
  // que a pessoa nem viu.
  const novo = aceitaModo(options);
  const modo = modoValido(draft, options);
  // Cor é cor DE BOTÃO: sem botão não há o que pintar. Mesma regra do prêmio, logo abaixo.
  const temBotao = popupHasButton(draft);
  const optional = <T,>(value: T | null): T | null | undefined => (value === null ? (edit ? null : undefined) : value);
  const startsAt = fromInputValue(draft.startsAt);
  const hasReward = !!draft.rewardPoints.trim();
  const body: PopupBody = {
    title: draft.title.trim(),
    body: optional(draft.body.trim() || null),
    image_url: optional(draft.imageUrl || null),
    // A descrição é da imagem: sem imagem, não há o que descrever (senão fica guardada uma
    // descrição que a pessoa não vê mais na tela nem consegue apagar).
    ...(novo ? { image_alt: optional(draft.imageUrl ? draft.imageAlt.trim() || null : null), layout: modo } : {}),
    theme: draft.theme,
    icon: optional(draft.icon || null),
    button_label: optional(draft.buttonLabel.trim() || null),
    target: optional(buildTarget(draft, options)),
    audience: draft.audience,
    campaign_id: draft.audience === "campaign" ? draft.campaignId : edit ? null : undefined,
    priority: Number(draft.priority),
    // Normalizadas aqui também: o servidor guarda num formato só, e o painel manda no mesmo.
    ...(novo
      ? {
          button_color: optional(temBotao ? (normalizeHex(draft.buttonColor) ?? null) : null),
          button_text_color: optional(temBotao ? (normalizeHex(draft.buttonTextColor) ?? null) : null),
        }
      : {}),
    reward_points: optional(hasReward ? Number(draft.rewardPoints) : null),
    reward_label: optional(hasReward ? draft.rewardLabel.trim() || null : null),
    ...(startsAt ? { starts_at: startsAt } : {}),
  };
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as PopupBody;
}

/** Cliques ÷ vistos, em %; "—" sem nenhuma visualização. */
export function clickRate(views: number, clicks: number): string {
  if (views <= 0) return "—";
  return `${((clicks / views) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export const POPUP_FILTERS = [
  { value: "", label: "Todos" },
  { value: "live", label: "No ar" },
  { value: "scheduled", label: "Agendados" },
  { value: "expired", label: "Expirados" },
] as const;

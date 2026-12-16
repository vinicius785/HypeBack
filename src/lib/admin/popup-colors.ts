import { contrastRatio, CONTRAST_MIN } from "@/lib/admin/contrast";

/**
 * Cores do botão do pop-up: pares prontos primeiro, hex livre como saída.
 *
 * Um par é fundo E texto juntos, nunca uma cor só — a mesma lição das etiquetas da Comunidade
 * (`label-colors.ts`): escolhendo as duas em separado dá para criar um botão branco com texto
 * branco, que existe, funciona e é invisível.
 *
 * A diferença para as etiquetas é que lá o servidor guarda o NOME do par. Aqui o contrato da API é
 * hex (`button_color`, `button_text_color`), então o par é atalho de tela: o que viaja são as duas
 * cores. Por isso "Outra cor" existe — a marca pode precisar de uma combinação que não está aqui.
 *
 * Todos os pares abaixo passam de `CONTRAST_MIN`, e o teste garante isso: par pronto que não se lê
 * não é par pronto.
 */
export interface PopupColorPair {
  key: string;
  /** Como a pessoa vê e ouve o par. */
  label: string;
  /** Fundo do botão, `#rrggbb`. */
  background: string;
  /** Texto do botão, `#rrggbb`. */
  text: string;
}

export const POPUP_COLOR_PAIRS: readonly PopupColorPair[] = [
  { key: "brand", label: "Roxo da marca", background: "#9e2cfa", text: "#ffffff" },
  { key: "ink", label: "Preto", background: "#050505", text: "#ffffff" },
  { key: "light", label: "Branco", background: "#ffffff", text: "#050505" },
  { key: "green", label: "Verde", background: "#065f46", text: "#ffffff" },
  { key: "blue", label: "Azul", background: "#075985", text: "#ffffff" },
] as const;

/** O par escolhido, quando as duas cores do rascunho são exatamente um deles. */
export function matchPair(background: string, text: string): PopupColorPair | null {
  const bg = normalizeHex(background);
  const ink = normalizeHex(text);
  if (!bg || !ink) return null;
  return POPUP_COLOR_PAIRS.find((pair) => pair.background === bg && pair.text === ink) ?? null;
}

/** `#rrggbb` minúsculo, venha com ou sem `#`; `null` se não for cor de 6 dígitos. */
export function normalizeHex(value: string): string | null {
  const text = value.trim().replace(/^#/, "").toLowerCase();
  return /^[0-9a-f]{6}$/.test(text) ? `#${text}` : null;
}

/** Mensagem do campo de cor, no formato da casa; `null` quando serve (vazio serve: é "cor do app"). */
export function hexColorError(value: string): string | null {
  if (!value.trim()) return null;
  return normalizeHex(value) ? null : "Use 6 dígitos, como #ff8800.";
}

/** Razão de contraste do par escolhido, para o aviso; `null` quando falta cor. */
export function pairContrast(background: string, text: string): number | null {
  const bg = normalizeHex(background);
  const ink = normalizeHex(text);
  return bg && ink ? contrastRatio(bg, ink) : null;
}

export { CONTRAST_MIN };

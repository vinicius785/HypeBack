import type { CSSProperties } from "react";

/**
 * Cores de etiqueta: seis, fixas.
 *
 * Cada uma é um PAR de fundo e texto, não uma cor só. É o que garante que o nome sempre se lê —
 * com hex livre dá para criar uma etiqueta ilegível e ninguém percebe até ela estar no feed, na
 * frente dos membros.
 *
 * Os pares são os mesmos das etiquetas coloridas do quadro de projetos
 * (`agency-projects/board/task-menus.tsx`). Lá eles são sorteados pelo nome; aqui o administrador
 * escolhe. Não importei de lá porque aquilo é de outra área e a paleta não é exportada — vale
 * juntar as duas num lugar só, mas isso mexe numa tela que funciona e ninguém pediu.
 *
 * O servidor guarda o NOME (`blue`), nunca o hex: assim o par nunca se separa, e um tema escuro
 * pode usar outro par sem precisar de migration.
 */
export const LABEL_COLORS = ["blue", "pink", "green", "purple", "amber", "orange"] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

const PAIRS: Record<LabelColor, readonly [string, string]> = {
  blue: ["#e0f2fe", "#075985"],
  pink: ["#fde2e8", "#9f1239"],
  green: ["#d1fae5", "#065f46"],
  purple: ["#ede9fe", "#5b21b6"],
  amber: ["#fef3c7", "#92400e"],
  orange: ["#ffe4d6", "#9a3412"],
};

/** Nome em português, para quem ouve a tela em vez de ver. */
export const LABEL_COLOR_NAMES: Record<LabelColor, string> = {
  blue: "Azul",
  pink: "Rosa",
  green: "Verde",
  purple: "Roxo",
  amber: "Âmbar",
  orange: "Laranja",
};

export function isLabelColor(value: unknown): value is LabelColor {
  return typeof value === "string" && (LABEL_COLORS as readonly string[]).includes(value);
}

/**
 * O par como variáveis CSS. Sem cor (ou com uma cor que o servidor inventou) devolve `undefined`,
 * e o chip cai no cinza de sempre — que é o estado de toda etiqueta criada antes desta mudança.
 */
export function labelColorStyle(color?: string | null): CSSProperties | undefined {
  if (!isLabelColor(color)) return undefined;
  const [bg, fg] = PAIRS[color];
  return { "--chip-bg": bg, "--chip-fg": fg } as CSSProperties;
}

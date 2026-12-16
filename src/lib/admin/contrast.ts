/**
 * Contraste entre duas cores, para avisar quando um botão fica ilegível.
 *
 * A conta é a razão de contraste do padrão de acessibilidade: luminância relativa de cada cor,
 * `(clara + 0,05) / (escura + 0,05)`. Vai de 1 (as duas iguais) a 21 (preto no branco).
 *
 * Fica aqui, e não na tela, porque é cálculo puro e testável — e porque a próxima tela que deixar
 * alguém escolher cor vai precisar da mesma conta.
 */

/** `#rrggbb`, `rrggbb` ou `#rgb` → [r, g, b] de 0 a 255; `null` se não for cor. */
export function parseHexColor(value: string): [number, number, number] | null {
  const text = value.trim().replace(/^#/, "");
  const full = text.length === 3 ? text.replace(/./g, (c) => c + c) : text;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminância relativa (0 preto, 1 branco). */
function luminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Razão de contraste entre duas cores, de 1 a 21; `null` quando alguma não é cor. */
export function contrastRatio(a: string, b: string): number | null {
  const first = parseHexColor(a);
  const second = parseHexColor(b);
  if (!first || !second) return null;
  const light = Math.max(luminance(first), luminance(second));
  const dark = Math.min(luminance(first), luminance(second));
  return (light + 0.05) / (dark + 0.05);
}

/**
 * A partir daqui o texto se lê. 4,5:1 é o mínimo do padrão para texto comum, que é o tamanho de um
 * rótulo de botão. O painel AVISA abaixo disso; nunca bloqueia, porque a marca pode ter razão.
 */
export const CONTRAST_MIN = 4.5;

/** "2,1:1", como a pessoa lê. */
export function formatRatio(ratio: number): string {
  return `${ratio.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}:1`;
}

/**
 * Funcionalidades cujo limite é um multiplicador (1x, 1,5x, 2x). A API guarda um inteiro, então o valor fica em
 * centésimos: 100 = 1x, 150 = 1,5x, 200 = 2x. A tela mostra e edita como multiplicador.
 */
export const MULTIPLIER_KEYS: ReadonlySet<string> = new Set(["hype_points_multiplicador"]);

export const isMultiplier = (key: string): boolean => MULTIPLIER_KEYS.has(key);

/** `150` → `"1,5"` (o texto do campo, sem o "x"). */
export function multiplierText(hundredths: string): string {
  if (hundredths === "") return "";
  const value = Number(hundredths) / 100;
  return Number.isFinite(value) ? String(value).replace(".", ",") : "";
}

/** `"1,5"` → `"150"`; texto que não é número vira `null`, e vazio vira `""`. */
export function multiplierToHundredths(text: string): string | null {
  const clean = text.trim().replace(",", ".");
  if (clean === "") return "";
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return String(Math.round(Number(clean) * 100));
}

/** O limite como a pessoa lê: `1,5x` para multiplicador, o número para o resto, "sem limite" quando vazio. */
export function limitLabel(key: string, limit: string): string {
  if (limit === "") return "liberado, sem limite";
  return isMultiplier(key) ? `liberado, ${multiplierText(limit)}x` : `liberado, limite ${limit}`;
}

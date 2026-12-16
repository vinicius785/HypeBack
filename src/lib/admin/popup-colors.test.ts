/**
 * Cores do botão do pop-up.
 *
 * O QUE PRECISA FUNCIONAR: todo par pronto se lê; hex com ou sem "#" vira um formato só; a razão de
 * contraste é a do padrão.
 * O QUE NÃO PODE ACONTECER: par pronto ilegível na lista — é a única promessa que o atalho faz.
 */
import { describe, expect, it } from "vitest";

import { contrastRatio, CONTRAST_MIN, formatRatio } from "./contrast";
import { hexColorError, matchPair, normalizeHex, pairContrast, POPUP_COLOR_PAIRS } from "./popup-colors";

describe("cores do botão", () => {
  it("todo par pronto passa do mínimo legível", () => {
    for (const par of POPUP_COLOR_PAIRS) {
      const razao = contrastRatio(par.background, par.text);
      expect(razao, `${par.label} (${par.background} / ${par.text})`).not.toBeNull();
      expect(razao as number, `${par.label} tem ${formatRatio(razao as number)}`).toBeGreaterThanOrEqual(CONTRAST_MIN);
    }
  });

  it("guarda a cor num formato só, venha como vier", () => {
    expect(normalizeHex("#FF8800")).toBe("#ff8800");
    expect(normalizeHex("ff8800")).toBe("#ff8800");
    expect(normalizeHex(" #Ff8800 ")).toBe("#ff8800");
    expect(normalizeHex("#f80")).toBeNull();
    expect(normalizeHex("roxo")).toBeNull();
  });

  it("campo vazio serve (é a cor do app); errado tem mensagem", () => {
    expect(hexColorError("")).toBeNull();
    expect(hexColorError("   ")).toBeNull();
    expect(hexColorError("#ff8800")).toBeNull();
    expect(hexColorError("#xyz")).toBe("Use 6 dígitos, como #ff8800.");
  });

  it("reconhece o par escolhido, inclusive escrito de outro jeito", () => {
    const brand = POPUP_COLOR_PAIRS[0];
    expect(matchPair(brand.background.toUpperCase(), brand.text)?.key).toBe(brand.key);
    expect(matchPair("#123456", "#ffffff")).toBeNull();
  });

  it("branco no branco é o caso que o aviso existe para pegar", () => {
    const razao = pairContrast("#ffffff", "#ffffff");
    expect(razao).toBe(1);
    expect((razao as number) < CONTRAST_MIN).toBe(true);
    expect(formatRatio(razao as number)).toBe("1,0:1");
  });

  it("preto no branco é o contraste máximo", () => {
    expect(Math.round(contrastRatio("#000000", "#ffffff") as number)).toBe(21);
  });
});

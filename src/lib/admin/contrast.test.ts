/**
 * Razão de contraste.
 *
 * O QUE PRECISA FUNCIONAR: ler hex em qualquer escrita; a razão bater com os valores conhecidos do
 * padrão; o texto da razão sair em português.
 * O QUE NÃO PODE ACONTECER: devolver número quando a cor não é cor — número errado viraria aviso
 * errado, que é pior que aviso nenhum.
 */
import { describe, expect, it } from "vitest";

import { contrastRatio, formatRatio, parseHexColor } from "./contrast";

describe("contraste", () => {
  it("lê as escritas de hex que a pessoa pode digitar", () => {
    expect(parseHexColor("#ffffff")).toEqual([255, 255, 255]);
    expect(parseHexColor("000000")).toEqual([0, 0, 0]);
    expect(parseHexColor("#FFF")).toEqual([255, 255, 255]);
    expect(parseHexColor(" #ff8800 ")).toEqual([255, 136, 0]);
  });

  it("o que não é cor não vira número", () => {
    for (const texto of ["", "roxo", "#12345", "#gggggg", "rgb(0,0,0)"]) {
      expect(parseHexColor(texto), texto).toBeNull();
      expect(contrastRatio(texto, "#ffffff"), texto).toBeNull();
    }
  });

  it("bate com os valores conhecidos do padrão", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 2);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // cinza médio no branco, valor de referência do padrão
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 1);
  });

  it("a ordem das cores não muda a razão", () => {
    expect(contrastRatio("#9e2cfa", "#ffffff")).toBe(contrastRatio("#ffffff", "#9e2cfa"));
  });

  it("escreve a razão como se lê em português", () => {
    expect(formatRatio(4.5)).toBe("4,5:1");
    expect(formatRatio(21)).toBe("21,0:1");
  });
});

import { describe, expect, it } from "vitest";

import { TAG_COLORS } from "@/components/agency-projects/board/task-menus";
import { LABEL_COLORS, labelColorStyle } from "./label-colors";

describe("paleta das etiquetas", () => {
  it("é a mesma do quadro de projetos, par por par", () => {
    // As duas listas são duplicadas de propósito: o quadro sorteia uma cor pelo nome, a Comunidade
    // deixa escolher, e acoplar as duas áreas por causa de seis hexadecimais sairia mais caro que
    // mantê-las iguais. O que NÃO pode é divergirem sem ninguém ver — é para isso que este teste
    // existe. Se alguém mudar uma cor lá, ele quebra aqui e a pessoa decide, em vez de descobrir
    // meses depois com dois roxos diferentes no produto.
    const daqui = LABEL_COLORS.map((cor) => {
      const s = labelColorStyle(cor) as Record<string, string>;
      return [s["--chip-bg"], s["--chip-fg"]];
    });
    expect(daqui).toEqual(TAG_COLORS.map(([bg, fg]) => [bg, fg]));
  });

  it("cor desconhecida não pinta nada, em vez de inventar uma", () => {
    // Vem do servidor: um valor fora da lista cai no chip cinza de sempre, que é o certo.
    expect(labelColorStyle("turquesa")).toBeUndefined();
    expect(labelColorStyle(null)).toBeUndefined();
    expect(labelColorStyle(undefined)).toBeUndefined();
  });
});

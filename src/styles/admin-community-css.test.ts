/**
 * Posições desta folha que alguém arrumaria "para ficar igual ao resto" e, arrumando, quebraria. O jsdom não
 * calcula cascata nem altura, então a folha é lida como texto — do jeito que os outros testes de CSS do
 * projeto fazem.
 *
 * O escopo é estreito de propósito. Nenhuma destas é regra da folha ou do projeto: são três posições
 * específicas, cada uma com o motivo ao lado. Não adianta esticar nenhuma para uma frase mais larga — aqui
 * mesmo o `.adm-picker-cap small` corta o conteúdo do post em 2 linhas sem saída, e fora da folha há mais
 * (`.gdesc`, `.lst-desc`, `.adm-ntf-msg small`).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "admin-community.css"), "utf8");

/** A declaração do corte, em qualquer ordem de propriedades dentro da regra. */
function rule(selector: string): string {
  const found = css.match(new RegExp(`^${selector.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\s*\\{[^}]*\\}`, "m"));
  if (!found) throw new Error(`regra não encontrada: ${selector}`);
  return found[0];
}

describe("corte do texto da Comunidade", () => {
  // corte só com saída: no feed a saída é o "Ver tudo" (`.cut` só entra quando o botão existe); no diálogo
  // não há saída que faça sentido, porque o trecho é a prova que o moderador lê antes de apagar.
  it("o trecho citado no diálogo de remover não corta: é a prova do que está sendo apagado", () => {
    expect(rule(".pv .adm-com-quote")).not.toMatch(/line-clamp|display:\s*-webkit-box/);
  });

  it("o post do feed corta só pelo modificador, nunca no estado normal do parágrafo", () => {
    // sem o `.cut`, um post entre o limite da coluna estreita e o de caracteres sumiria sem botão nenhum
    expect(rule(".pv .adm-com-text")).not.toMatch(/line-clamp|display:\s*-webkit-box/);
    expect(rule(".pv .adm-com-text.cut")).toMatch(/-webkit-line-clamp:\s*4/);
    expect(rule(".pv .adm-com-text.cut.open")).toMatch(/-webkit-line-clamp:\s*unset/);
  });
});

describe("hierarquia dos links do item do feed", () => {
  it("o nome do autor sublinha fraco; o endereço dentro do post é que leva tinta cheia", () => {
    // Os dois são link e dividem o mesmo bloco. Com os dois em tinta cheia a tela vira 35 linhas iguais e o
    // endereço — que é o que decide se a publicação fica — deixa de saltar. Medido no preview.
    const autor = rule(".pv .adm-com-author");
    expect(autor).toMatch(/text-decoration:\s*underline/);
    // a força é a do kit (`--adm-rule`); o que o teste tranca é a HIERARQUIA, não o valor:
    // o nome não pode usar tinta cheia em repouso, que é o que o endereço usa.
    expect(autor).not.toMatch(/text-decoration-color:\s*var\(--ink\)/);
    expect(autor).toMatch(/text-decoration-color:\s*var\(--adm-rule\)/);
    // tinta cheia só no hover
    expect(rule(".pv .adm-com-author:hover")).toMatch(/text-decoration-color:\s*var\(--ink\)/);
  });

  it("o alvo do nome não alcança a primeira linha do post", () => {
    // o `::after` do `adm-textlink` alcançava, e clicar no texto abria a ficha. A margem do `.adm-com-text`
    // é o teto: o inset de baixo tem de caber nela.
    const after = rule(".pv .adm-com-author::after");
    const baixo = after.match(/inset:\s*-?\d+px\s+-?\d+px\s+-(\d+)px/);
    expect(baixo).not.toBeNull();
    const margemDoTexto = rule(".pv .adm-com-text").match(/margin:\s*(\d+)px/);
    expect(margemDoTexto).not.toBeNull();
    expect(Number(baixo![1])).toBeLessThanOrEqual(Number(margemDoTexto![1]));
  });
});

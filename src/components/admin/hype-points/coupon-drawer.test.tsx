/**
 * Estoque de códigos de cupom de um item do marketplace.
 *
 * O QUE PRECISA FUNCIONAR: ver quantos códigos sobram e quantos foram usados; avisar quando acabam, inclusive com
 * o filtro ligado; importar em lote dizendo quantos entraram e quantos já existiam; excluir um código disponível.
 * O QUE NÃO PODE ACONTECER: o código à mostra sem ninguém pedir, nem para quem não é administrador da
 * plataforma; a caixa do código alterada na importação; excluir código já entregue a um criador; importar lista
 * vazia ou acima do teto.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listCoupons: vi.fn(), importCoupons: vi.fn(), deleteCoupon: vi.fn(), isAdmin: true }));

vi.mock("@/shared/services/admin-coupons", () => ({
  listCoupons: mocks.listCoupons,
  importCoupons: mocks.importCoupons,
  deleteCoupon: mocks.deleteCoupon,
}));
vi.mock("@/hooks/admin/use-admin-team", () => ({
  useAdminCapabilities: () => ({
    role: mocks.isAdmin ? "admin" : "support",
    loading: false,
    isAdmin: mocks.isAdmin,
    can: () => mocks.isAdmin,
  }),
}));

import { COUPON_IMPORT_MAX, readCouponList, type CouponCode } from "@/shared/coupons.types";
import type { MarketItem } from "@/shared/marketplace.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { COUPON_MASK, couponLine } from "./coupon-format";
import { CouponDrawer } from "./coupon-drawer";

const ITEM = {
  id: "mk-1",
  title: "7 dias de plano Pro",
  short_description: "Uma semana de Pro.",
  about: "",
  kind: "digital",
  cost_points: 300,
  images: [],
  stock: null,
  min_plan: "free",
  featured: false,
  active: true,
  details: [],
  per_creator_limit: 1,
  digital_action: { kind: "coupon", group_id: "" },
  redeemed: 2,
  coupons_available: 3,
} as MarketItem;

const FREE: CouponCode = { id: "cp-3", code: "PRO7dias-E5F6", status: "available", used_at: null, used_by: null };
const USED: CouponCode = {
  id: "cp-1",
  code: "PRO7DIAS-A1B2",
  status: "used",
  used_at: "2026-12-01T12:00:00.000Z",
  used_by: { id: "cr-1", name: "Amanda Ramos" },
};

function serve(rows: CouponCode[], available: number, used: number) {
  mocks.listCoupons.mockResolvedValue({
    data: rows,
    meta: { page: 1, per_page: 20, total: rows.length, available, used },
  });
}

const render = () => renderRoutes([{ path: "/admin/marketplace", component: () => <CouponDrawer item={ITEM} onClose={() => {}} /> }], "/admin/marketplace");

beforeEach(() => {
  mocks.isAdmin = true;
  mocks.listCoupons.mockReset();
  mocks.importCoupons.mockReset();
  mocks.deleteCoupon.mockReset();
  mocks.importCoupons.mockResolvedValue({ added: 2, duplicated: [] });
  mocks.deleteCoupon.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  // `clipboard` não existe no jsdom até um caso criar o falso: apagar devolve o estado de antes, para o falso
  // não valer nos casos seguintes.
  Reflect.deleteProperty(navigator, "clipboard");
});

function fakeClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

describe("como o código é escrito quando está escondido", () => {
  it("não mostra pedaço nenhum do código", () => {
    expect(COUPON_MASK).not.toMatch(/[a-z0-9]/i);
  });

  it("é a posição na lista que diz de qual código se trata", () => {
    expect(couponLine(21)).toBe("linha 21");
  });
});

describe("lê os códigos que a pessoa colou", () => {
  it("aceita linha, vírgula, ponto e vírgula e tabulação, sem repetir", () => {
    const { codes, repeated } = readCouponList(" a1 \nb2,c3;\td4\n a1 \n\n");
    expect(codes).toEqual(["a1", "b2", "c3", "d4"]);
    expect(repeated).toBe(1);
  });

  it("mantém a caixa: o código é um segredo, não um rótulo", () => {
    expect(readCouponList("PRO7dias-E5F6").codes).toEqual(["PRO7dias-E5F6"]);
  });

  it("lista vazia não vira um código em branco", () => {
    expect(readCouponList("\n , ; \n").codes).toEqual([]);
  });
});

describe("estoque de códigos", () => {
  it("mostra quantos sobram e quantos foram usados", async () => {
    serve([FREE, USED], 3, 2);
    render();

    expect(await screen.findByText("3 disponíveis")).toBeInTheDocument();
    expect(screen.getByText("2 usados")).toBeInTheDocument();
    expect(screen.getByText("Amanda Ramos")).toBeInTheDocument();
  });

  it("o código não aparece, nem por pedaço, até alguém pedir para ver", async () => {
    serve([FREE], 1, 0);
    render();

    expect(await screen.findByText(COUPON_MASK)).toBeInTheDocument();
    expect(screen.queryByText(/E5F6/)).not.toBeInTheDocument();
    // a linha é o que diferencia um código escondido do outro
    expect(screen.getByText("linha 1")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mostrar o código da linha 1" }));

    expect(screen.getByText("PRO7dias-E5F6")).toBeInTheDocument();
    expect(screen.queryByText(COUPON_MASK)).not.toBeInTheDocument();
  });

  it("com a lista toda escondida, é a linha que diz um código do outro", async () => {
    serve([FREE, { ...FREE, id: "cp-4", code: "PRO7dias-G7H8" }], 2, 0);
    render();

    expect(await screen.findAllByText(COUPON_MASK)).toHaveLength(2);
    expect(screen.getByText("linha 1")).toBeInTheDocument();
    expect(screen.getByText("linha 2")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mostrar o código da linha 2" }));

    expect(screen.getByText("PRO7dias-G7H8")).toBeInTheDocument();
    expect(screen.queryByText("PRO7dias-E5F6")).not.toBeInTheDocument();
  });

  it("na segunda página a contagem continua de onde parou", async () => {
    // o tamanho de página é o que a API devolveu (aqui, de propósito, diferente do que a tela pediu): a
    // numeração das linhas tem de seguir ele, senão discorda da própria paginação
    const perPage = 5;
    mocks.listCoupons.mockImplementation((params: { page: number }) =>
      Promise.resolve({
        data: [{ ...FREE, id: `cp-p${params.page}` }],
        meta: { page: params.page, per_page: perPage, total: 25, available: 25, used: 0 },
      }),
    );
    render();

    await screen.findByText("linha 1");
    await userEvent.click(screen.getByRole("button", { name: "Próxima página" }));

    expect(await screen.findByText("linha 6")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar o código da linha 6" })).toBeInTheDocument();
  });

  it("ocultar devolve a máscara", async () => {
    serve([FREE], 1, 0);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Mostrar o código da linha 1" }));
    // o próprio verbo do botão diz o estado; não há `aria-pressed` para contradizê-lo
    const hide = screen.getByRole("button", { name: "Ocultar o código da linha 1" });
    expect(hide).not.toHaveAttribute("aria-pressed");

    await userEvent.click(hide);

    expect(screen.getByText(COUPON_MASK)).toBeInTheDocument();
    expect(screen.queryByText("PRO7dias-E5F6")).not.toBeInTheDocument();
  });

  it("copiar manda o código inteiro sem precisar mostrá-lo", async () => {
    const writeText = fakeClipboard();
    serve([FREE], 1, 0);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Copiar o código da linha 1" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("PRO7dias-E5F6"));
    expect(screen.getByText(COUPON_MASK)).toBeInTheDocument();
  });

  it("não mostra o estoque a quem não é administrador da plataforma", async () => {
    mocks.isAdmin = false;
    serve([FREE, USED], 3, 2);
    render();

    expect(await screen.findByText(/só o administrador da plataforma vê o estoque/i)).toBeInTheDocument();
    expect(screen.queryByText("PRO7dias-E5F6")).not.toBeInTheDocument();
    expect(screen.queryByText(COUPON_MASK)).not.toBeInTheDocument();
    expect(mocks.listCoupons).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Importar códigos" })).not.toBeInTheDocument();
  });

  it("avisa quando não sobra nenhum código", async () => {
    serve([USED], 0, 1);
    render();

    expect(await screen.findByText(/ninguém consegue resgatar este item/i)).toBeInTheDocument();
  });

  it("o aviso continua com o filtro ligado, porque é do item e não da consulta", async () => {
    serve([USED], 0, 1);
    render();

    await screen.findByText(/ninguém consegue resgatar este item/i);
    await userEvent.click(screen.getByRole("button", { name: "Disponíveis" }));

    expect(await screen.findByText(/ninguém consegue resgatar este item/i)).toBeInTheDocument();
  });

  it("não oferece excluir um código já entregue", async () => {
    serve([USED], 0, 1);
    render();

    await screen.findByText(COUPON_MASK);
    expect(screen.queryByRole("button", { name: /^Excluir/ })).not.toBeInTheDocument();
  });

  it("importa em lote, do jeito que foi colado, e diz quantos já existiam", async () => {
    serve([FREE], 1, 0);
    mocks.importCoupons.mockResolvedValue({ added: 1, duplicated: ["PRO7dias-E5F6"] });
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Importar códigos" }));
    const dialog = await screen.findByRole("dialog", { name: "Importar códigos" });

    expect(within(dialog).getByRole("button", { name: "Importar" })).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText("Códigos"), "novo-1\nPRO7dias-E5F6");
    expect(within(dialog).getByText("2 códigos para importar.")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Importar 2 códigos" }));

    await waitFor(() => expect(mocks.importCoupons).toHaveBeenCalledWith("mk-1", ["novo-1", "PRO7dias-E5F6"]));
  });

  it("conta os repetidos da própria lista colada", async () => {
    serve([FREE], 1, 0);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Importar códigos" }));
    const dialog = await screen.findByRole("dialog", { name: "Importar códigos" });
    await userEvent.type(within(dialog).getByLabelText("Códigos"), "a1\na1\nb2");

    expect(within(dialog).getByText(/2 códigos para importar; 1 repetido na lista foi ignorado\./)).toBeInTheDocument();
  });

  it("não deixa passar do teto de uma vez", async () => {
    serve([FREE], 1, 0);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Importar códigos" }));
    const dialog = await screen.findByRole("dialog", { name: "Importar códigos" });
    const field = within(dialog).getByLabelText("Códigos");
    const demais = Array.from({ length: COUPON_IMPORT_MAX + 1 }, (_, i) => `C${i}`).join("\n");
    // `paste` em vez de `type`: são mais de 500 linhas.
    field.focus();
    await userEvent.paste(demais);

    expect(within(dialog).getByText(new RegExp(`no máximo ${COUPON_IMPORT_MAX}`, "i"))).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByRole("button", { name: /^Importar/ })).toBeDisabled();
  });

  it("excluir um código disponível manda o id certo", async () => {
    serve([FREE], 1, 0);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Excluir o código da linha 1" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Excluir código" }));

    await waitFor(() => expect(mocks.deleteCoupon).toHaveBeenCalledWith("mk-1", "cp-3"));
  });
});

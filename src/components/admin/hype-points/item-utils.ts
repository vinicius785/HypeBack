import { MAX_ITEM_IMAGES, type MarketItemBody } from "@/shared/marketplace.types";

export const EMPTY_ITEM: MarketItemBody = {
  title: "",
  short_description: "",
  about: "",
  kind: "digital",
  cost_points: 100,
  images: [],
  stock: null,
  min_plan: "free",
  featured: false,
  active: true,
  details: [],
  per_creator_limit: null,
  digital_action: { kind: "coupon", group_id: "" },
};

export type ItemField = "title" | "short_description" | "details" | "cost" | "stock" | "limit" | "action";

/** Erros do rascunho; cada passo do formulário valida os campos dele. */
export function itemErrors(v: MarketItemBody): Partial<Record<ItemField, string>> {
  const e: Partial<Record<ItemField, string>> = {};
  if (!v.title.trim()) e.title = "Informe o título";
  if (!v.short_description.trim()) e.short_description = "Escreva uma descrição curta";
  if (v.details.some((d) => (d.label.trim() === "") !== (d.value.trim() === ""))) e.details = "Preencha o rótulo e o valor, ou apague a linha";
  if (!(v.cost_points >= 1)) e.cost = "O custo mínimo é 1 ponto";
  if (v.stock !== null && !(v.stock >= 0)) e.stock = "Informe o estoque";
  if (v.per_creator_limit !== null && !(v.per_creator_limit >= 1)) e.limit = "O limite mínimo é 1";
  if (v.kind === "digital") {
    const a = v.digital_action;
    if (!a) e.action = "Escolha o benefício";
    else if (a.kind === "exclusive_group" && !a.group_id.trim()) e.action = "Informe o grupo exclusivo";
  }
  return e;
}

const FORMATS = ["image/jpeg", "image/png", "image/webp"];

/** Foto aceita: JPEG, PNG ou WebP, até 5 MB, e no máximo `MAX_ITEM_IMAGES` por item. */
export function validatePhoto(file: File, current: number): string | null {
  if (current >= MAX_ITEM_IMAGES) return `No máximo ${MAX_ITEM_IMAGES} fotos por item.`;
  if (!FORMATS.includes(file.type)) return "Use uma foto JPEG, PNG ou WebP.";
  if (file.size > 5 * 1024 * 1024) return "A foto passa de 5 MB.";
  return null;
}

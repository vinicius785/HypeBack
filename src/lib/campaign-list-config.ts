import type { ViewOption } from "@/components/page/page-kit";

/**
 * A lista de campanhas do workspace e a visão das campanhas de uma unidade (franquia) são a mesma: as mesmas abas de situação,
 * a mesma ordenação e as mesmas visões (cartões e lista). Este arquivo é a fonte única dessas regras.
 */
export type FilterKey = "all" | "active" | "draft" | "finished";
export type SortKey = "recent" | "pending" | "name";

export const FILTER_LABEL: Record<FilterKey, string> = {
  all: "Todas",
  active: "Ativas",
  draft: "Rascunhos",
  finished: "Finalizadas",
};

export const FILTERS: Record<FilterKey, (status: string) => boolean> = {
  all: () => true,
  active: (s) => s === "active" || s === "published",
  draft: (s) => s === "draft",
  finished: (s) => s === "finished" || s === "completed",
};

export const SORT_LABEL: Record<SortKey, string> = {
  recent: "Mais recentes",
  pending: "Mais pendências",
  name: "Nome (A–Z)",
};

export const SORT_OPTIONS = (Object.keys(SORT_LABEL) as SortKey[]).map((k) => [k, SORT_LABEL[k]] as const);

export const VIEW_OPTIONS: ViewOption<"grid" | "list">[] = [
  { id: "grid", icon: "grid", label: "Cartões" },
  { id: "list", icon: "list", label: "Lista" },
];

export const normalizeText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

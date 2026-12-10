/** Respostas de exemplo do dashboard de crescimento, no formato do contrato (testes e desenvolvimento sem a API). */
import type {
  GrowthActive,
  GrowthProfile,
  GrowthTimeline,
} from "@/shared/admin-growth.types";

export const ACTIVE: GrowthActive = {
  accounts: 9800,
  windows: [
    { days: 1, count: 410, pct_of_accounts: 4.2 },
    { days: 7, count: 1500, pct_of_accounts: 15.3 },
    { days: 15, count: 2300, pct_of_accounts: 23.5 },
    { days: 30, count: 3100, pct_of_accounts: 31.6 },
    { days: 90, count: 4800, pct_of_accounts: 49 },
  ],
  churned_30_90: 1700,
  history: [],
};


export const TIMELINE_MONTH: GrowthTimeline = {
  granularity: "month",
  periods: [
    { start: "2026-09-01", partial: false, accounts_new: 300, confirmed_pct: 70.5, applications: 120, applicants_distinct: 80, campaigns_created: 9, deposits_count: 4, deposits_amount_cents: 1000000 },
    { start: "2026-10-01", partial: false, accounts_new: 420, confirmed_pct: 66.1, applications: 180, applicants_distinct: 110, campaigns_created: 12, deposits_count: 6, deposits_amount_cents: 1500000 },
    { start: "2026-11-01", partial: true, accounts_new: 150, confirmed_pct: 40, applications: 60, applicants_distinct: 40, campaigns_created: 5, deposits_count: 2, deposits_amount_cents: 500000 },
  ],
};

export const TIMELINE_WEEK: GrowthTimeline = {
  granularity: "week",
  periods: [
    { start: "2026-11-16", partial: false, accounts_new: 90, confirmed_pct: 61, applications: 40, applicants_distinct: 30, campaigns_created: 3, deposits_count: 1, deposits_amount_cents: 100000 },
    { start: "2026-11-23", partial: true, accounts_new: 20, confirmed_pct: 30, applications: 8, applicants_distinct: 6, campaigns_created: 1, deposits_count: 0, deposits_amount_cents: 0 },
  ],
};

const BANDS = ["0-1k", "1k-5k", "5k-10k", "10k-50k", "50k-100k", "100k-500k", "500k-1M", "1M+"];
const bands = (counts: number[]) => BANDS.map((band, i) => ({ band, count: counts[i] ?? 0 }));

export const PROFILE: GrowthProfile = {
  accounts: 9800,
  gender: [
    { key: "female", count: 6000 },
    { key: "male", count: 2500 },
    { key: "nao-binario", count: 40 },
    { key: "not_informed", count: 1260 },
  ],
  niches: [
    { id: 1, name: "Beleza", parent_id: null, count: 1500 },
    { id: 11, name: "Maquiagem", parent_id: 1, count: 600 },
  ],
  no_niche: 6100,
  states: [
    { uf: "SP", count: 3000 },
    { uf: "RJ", count: 1200 },
  ],
  cities_top: [{ city: "São Paulo", uf: "SP", count: 1800 }],
  no_address: 2000,
  followers: {
    instagram: bands([100, 900, 700, 400, 80, 20, 3, 1]),
    tiktok: bands([200, 600, 300, 100, 20, 5, 1, 0]),
    youtube: bands([50, 100, 40, 10, 2, 1, 0, 0]),
  },
  with_network: { instagram: 5000, tiktok: 3000, youtube: 400, any: 6500 },
  with_network_pct: 66.3,
};

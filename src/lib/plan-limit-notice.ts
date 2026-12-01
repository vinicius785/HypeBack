/**
 * Aviso do bloqueio por plano. A API responde 402 com `PLAN_FEATURE_NOT_INCLUDED` (o plano não inclui a funcionalidade) ou
 * `PLAN_LIMIT_REACHED` (acabou o limite), junto de `feature`, `plan` e, no limite, `limit`. Um aviso só, para todas as telas,
 * em vez de cada serviço repetir a mensagem genérica do servidor.
 */
import { toast } from "sonner";

export interface PlanBlock {
  error: "PLAN_FEATURE_NOT_INCLUDED" | "PLAN_LIMIT_REACHED";
  feature?: string;
  plan?: string;
  limit?: number | null;
}

const FEATURE_LABEL: Record<string, string> = {
  franquias: "Franquias",
  campanhas: "Campanhas",
  application_boost: "o Boost de candidatura",
};

function planName(code: string | undefined): string {
  if (!code) return "atual";
  return code.charAt(0).toUpperCase() + code.slice(1);
}

/** Lê o corpo de um 402; `null` quando não é bloqueio de plano. */
export function parsePlanBlock(body: unknown): PlanBlock | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  if (o.error !== "PLAN_FEATURE_NOT_INCLUDED" && o.error !== "PLAN_LIMIT_REACHED") return null;
  return {
    error: o.error,
    feature: typeof o.feature === "string" ? o.feature : undefined,
    plan: typeof o.plan === "string" ? o.plan : undefined,
    limit: typeof o.limit === "number" ? o.limit : null,
  };
}

/** O texto que a pessoa lê. */
export function planBlockMessage(block: PlanBlock): string {
  const what = block.feature ? (FEATURE_LABEL[block.feature] ?? `a funcionalidade “${block.feature}”`) : "esta funcionalidade";
  const plan = planName(block.plan);
  if (block.error === "PLAN_FEATURE_NOT_INCLUDED") return `O plano ${plan} não inclui ${what}. Fale com a Hype para mudar de plano.`;
  const limit = block.limit != null ? ` (${block.limit})` : "";
  return `Você atingiu o limite do plano ${plan} para ${what}${limit}. Fale com a Hype para mudar de plano.`;
}

export function showPlanBlock(block: PlanBlock): void {
  // `id` fixo: várias chamadas bloqueadas em sequência mostram um aviso só.
  toast.error(planBlockMessage(block), { id: "plan-block" });
}

let installed = false;

/** Observa as respostas da API e avisa nos 402 de plano. Não muda a resposta: cada tela continua recebendo o erro como antes. */
export function installPlanLimitNotice(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const response = await original(...args);
    if (response.status === 402) {
      response
        .clone()
        .json()
        .then((body) => {
          const block = parsePlanBlock(body);
          if (block) showPlanBlock(block);
        })
        .catch(() => undefined);
    }
    return response;
  };
}

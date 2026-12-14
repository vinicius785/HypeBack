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
  application_boost: "o Boost de inscrição",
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

/** O próximo passo, sem botão: quem lê não tem como mexer no plano daqui. */
const SEM_ACAO = " Fale com a Hype para mudar de plano.";
/** O próximo passo, com botão: a frase ainda diz o que fazer; o botão é só o atalho. */
const COM_ACAO = " Mude de plano para continuar.";
/**
 * Um aviso que pede decisão fica mais tempo do que um que só informa — é o que o kit do Admin faz
 * (8 s para erro, 12 s para erro com botão). O padrão da casa, 5 s, é curto demais para ler e clicar.
 */
const DURACAO_COM_ACAO = 12_000;

/** O texto que a pessoa lê. Com botão no aviso, a frase não manda falar com a Hype: o caminho está ali. */
export function planBlockMessage(block: PlanBlock, comAcao = false): string {
  const fim = comAcao ? COM_ACAO : SEM_ACAO;
  const what = block.feature ? (FEATURE_LABEL[block.feature] ?? `a funcionalidade “${block.feature}”`) : "esta funcionalidade";
  const plan = planName(block.plan);
  if (block.error === "PLAN_FEATURE_NOT_INCLUDED") return `O plano ${plan} não inclui ${what}.${fim}`;
  const limit = block.limit != null ? ` (${block.limit})` : "";
  return `Você atingiu o limite do plano ${plan} para ${what}${limit}.${fim}`;
}

/**
 * O que o botão do aviso faz, ou `null` quando ele não deve aparecer.
 *
 * Este módulo é um interceptador de `fetch` instalado no arranque: ele vive fora do React e não tem como saber
 * quem está logado nem em qual marca. Então quem sabe — uma peça dentro do WorkspaceProvider — liga e desliga a
 * ação aqui conforme o papel da pessoa. Sem ninguém ligar, o aviso continua sendo só texto, como era.
 */
let planAction: (() => void) | null = null;

export function setPlanBlockAction(run: (() => void) | null): void {
  planAction = run;
}

export function showPlanBlock(block: PlanBlock): void {
  // `id` fixo: várias chamadas bloqueadas em sequência mostram um aviso só.
  const acao = planAction;
  toast.error(planBlockMessage(block, acao !== null), {
    id: "plan-block",
    ...(acao ? { action: { label: "Gerenciar plano", onClick: acao }, duration: DURACAO_COM_ACAO } : {}),
  });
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

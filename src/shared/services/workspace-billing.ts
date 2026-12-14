import { apiPost } from "@/lib/http-client";

/**
 * Código de uso único, de 60 segundos, que abre a assinatura da marca no site
 * (`POST /backoffice/billing/code`). O alvo é o workspace do cabeçalho da chamada, nunca um id enviado por
 * aqui: é o que impede alguém de pedir um código para a marca alheia.
 */
export interface BillingCode {
  /** O código em claro. A API guarda só o hash, então ele não é recuperável depois: use e descarte. */
  code: string;
  /** Quando o código deixa de valer, em ISO. */
  expires_at: string;
  /** Pronto para o fim da URL: `#code=…`. Vai no FRAGMENTO, que o navegador nunca envia ao servidor. */
  url_fragment: string;
}

/** A página do site que recebe o código. Sem um código válido ela só diz para abrir pelo painel. */
export const PLAN_SITE_URL = "https://www.hypeapp.com.br/planos/";

export const requestPlanCode = () => apiPost<BillingCode>("/billing/code");

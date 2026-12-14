import { toast } from "sonner";

import type { ApiError } from "@/lib/workspace-state/api-error";
import { PLAN_SITE_URL, requestPlanCode } from "@/shared/services/workspace-billing";

/**
 * Quem pode mexer no plano da marca: o proprietário e o administrador — plano é dinheiro.
 * Agência fica de fora porque a regra de planos vale só para marca e criador, e ela nunca é barrada
 * (ver `usePlanGate`): oferecer plano a quem não tem limite seria vender o que não muda nada.
 */
export function canManagePlan(role: string | undefined, isAgency: boolean): boolean {
  if (isAgency) return false;
  return role === "owner" || role === "admin";
}

/**
 * Abre a assinatura da marca no site, com o código de 60 segundos no fragmento da URL.
 *
 * Um lugar só, porque dois pontos do produto levam a esse mesmo caminho: a seção Plano das Configurações e o
 * aviso de bloqueio por plano. O código é pedido no clique, nunca guardado: ele vale um minuto e uma vez.
 */
let abrindo = false;

export async function openPlanOnSite(): Promise<void> {
  // A trava mora AQUI, não em quem chama: são dois pontos do produto no mesmo caminho, e o do aviso não tem
  // estado próprio. Sem ela, cada clique repetido abre outra aba e queima outro código.
  if (abrindo) return;
  abrindo = true;
  // A aba é aberta AQUI, ainda dentro do clique: depois do `await` o navegador já não reconhece o gesto da
  // pessoa e bloqueia a janela sem avisar.
  const aba = window.open("about:blank", "_blank");
  if (aba) aba.opener = null;
  try {
    const { url_fragment } = await requestPlanCode();
    const destino = `${PLAN_SITE_URL}${url_fragment}`;
    if (aba) aba.location.replace(destino);
    // Janela bloqueada pelo navegador: em vez de não acontecer nada, vai nesta mesma aba.
    else window.location.assign(destino);
  } catch (erro) {
    aba?.close();
    // `id` fixo: duas falhas seguidas trocam o mesmo aviso em vez de empilhar.
    toast.error(mensagemDeFalha(erro), { id: "plan-site" });
  } finally {
    abrindo = false;
  }
}

/**
 * O 403 do servidor merece frase própria: mandar "tente novamente" a quem não tem permissão é pedir que
 * insista no impossível. O cliente já esconde o botão de quem não pode (`canManagePlan`), então o 403 chega
 * quando o papel mudou em outro lugar ou o servidor aplica uma regra que a tela não conhece — e aí dizer o
 * motivo é o que permite à pessoa resolver, falando com quem administra.
 *
 * Só o 403 muda. Qualquer outra falha — rede, servidor fora, código expirado — continua pedindo nova
 * tentativa, que é a atitude certa para ela.
 */
function mensagemDeFalha(erro: unknown): string {
  const status = (erro as ApiError | undefined)?.status;
  if (status === 403) return "Você não tem permissão para gerenciar o plano. Fale com quem administra o workspace.";
  return "Não foi possível abrir o plano. Tente novamente.";
}

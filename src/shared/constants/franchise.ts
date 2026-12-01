/**
 * Franquias (visão da marca-mãe e da unidade): ligado. Quem vê o menu é decidido pela API: a marca-mãe com vínculo ativo, a marca que
 * "pode criar unidades" (`can_create_units`: tem permissão e não é agência; isso NÃO vem do plano) e a unidade da rede. Para a marca-mãe o
 * menu ainda exige que o plano do workspace inclua a funcionalidade `franquias` (Admin > Planos); a unidade da rede não depende do próprio plano. Com `false` o item some do menu para todos e a rota `/franchise` leva ao Início.
 */
export const FRANCHISE_ENABLED = true;

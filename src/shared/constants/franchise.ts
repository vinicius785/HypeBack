/**
 * Franquias (visão da marca-mãe e da unidade): ligado. Quem vê o menu é decidido pela API: a marca-mãe com vínculo ativo, a marca que
 * "pode criar unidades" (`can_create_units`, que o plano do workspace libera pela funcionalidade `franquias` configurada no Admin > Planos) e
 * a unidade da rede. Com `false` o item some do menu para todos e a rota `/franchise` leva ao Início.
 */
export const FRANCHISE_ENABLED = true;

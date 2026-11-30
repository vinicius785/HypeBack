/**
 * Franquias (visão da marca-mãe): desligado por enquanto. A API ainda não tem as rotas `/backoffice/franchise/...`
 * (o contrato sai na PR 2 da API). Com `false`, o item "Franquias" não aparece no menu e a rota `/franchise` leva ao Início.
 * Para ligar quando a API estiver pronta: troque para `true` e troque o adaptador (`shared/services/franchise.ts`, `USE_MOCK`).
 */
export const FRANCHISE_ENABLED = false;

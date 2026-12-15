import { useEffect, useId, useMemo, useRef, useState } from "react";

import { AdminDialog, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useMarketItemMutations } from "@/hooks/admin/use-admin-marketplace";
import { useAdminPlans } from "@/hooks/admin/use-admin-plans";
import {
  DIGITAL_ACTIONS,
  itemPlanLabel,
  type DigitalAction,
  type MarketItem,
  type MarketItemBody,
} from "@/shared/marketplace.types";

import { DetailRows } from "./detail-rows";
import { EMPTY_ITEM, itemErrors, type ItemField } from "./item-utils";
import { ItemPreview } from "./item-preview";
import { PhotoStrip } from "./photo-strip";

import "@/styles/admin-hype-points.css";

const STEPS: [string, string][] = [
  ["O item", "Nome, tipo e custo"],
  ["Como aparece", "Fotos e texto no app"],
  ["Regras", "Estoque, limite e quem resgata"],
];

/** Campos que cada passo valida antes de deixar continuar. */
const STEP_FIELDS: ItemField[][] = [["title", "short_description", "cost"], ["details"], ["action", "stock", "limit"]];

const KINDS = [
  { key: "digital", label: "Benefício digital", hint: "Entregue sozinho no resgate." },
  { key: "physical", label: "Produto físico", hint: "Vira um pedido para despachar." },
] as const;

const bodyOf = (item?: MarketItem): MarketItemBody => {
  if (!item) return EMPTY_ITEM;
  const { id: _id, redeemed: _redeemed, ...body } = item;
  return body;
};

const onlyDigits = (text: string) => Number.parseInt(text.replace(/\D/g, ""), 10) || 0;

/**
 * "Novo item" e "Editar item" do marketplace, em três passos — o item, como aparece, as regras —, no mesmo
 * esqueleto de "Criar grupo", dos pop-ups e das notificações.
 *
 * Gravando, Esc, o fundo e o botão de fechar não fecham, e os botões de passo ficam desabilitados. Com algo
 * mexido, o clique no fundo não fecha (Esc e "Fechar" continuam fechando). O passo atual é anunciado
 * (`aria-current="step"`), e "Continuar" com erro fica no passo em vez de avançar.
 */
export function ItemDialog({ item, onClose }: { item?: MarketItem; onClose: () => void }) {
  const { create, update } = useMarketItemMutations();
  /* Os planos saem do catálogo (`/admin/plans?audience=user`), já filtrados pelos ativos e na ordem dele:
     um plano novo aparece aqui sozinho, sem lista escrita à mão nesta tela. */
  const plans = useAdminPlans("user");
  const saving = create.isPending || update.isPending;

  const ids = { title: useId(), short: useId(), cost: useId(), about: useId(), stock: useId(), limit: useId(), group: useId(), details: useId() };

  const base = bodyOf(item);
  const [v, setV] = useState<MarketItemBody>(base);
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(0);

  const baseline = useRef(JSON.stringify(base));
  const dirty = JSON.stringify(v) !== baseline.current;

  // Onde o foco cai para cada campo com problema. É pelo CAMPO, na ordem declarada em `STEP_FIELDS`, como faz
  // `focusFirstError` em "Criar grupo": a ordem dos controles dentro da caixa não é a ordem dos campos — no
  // benefício digital o grupo de opções vem antes do campo de texto, e um Espaço ali trocaria a escolha.
  const focusId = (field: ItemField) =>
    field === "title" ? ids.title
    : field === "short_description" ? ids.short
    : field === "cost" ? ids.cost
    : field === "details" ? ids.details
    : field === "stock" ? ids.stock
    : field === "limit" ? ids.limit
    // "Informe o grupo exclusivo" é do campo de texto; "Escolha o benefício" é da escolha, que não tem campo.
    : v.digital_action?.kind === "exclusive_group" ? ids.group
    : `${ids.group}-opts`;

  // Cada tentativa barrada incrementa `alert`, e o efeito abaixo roda depois do render — que é quando os campos
  // já estão no DOM. Sem isso o foco fica no "Continuar" e o leitor de tela não anuncia nada.
  const [alert, setAlert] = useState(0);
  const alertStep = useRef(0);
  useEffect(() => {
    if (!alert) return;
    const field = STEP_FIELDS[alertStep.current].find((f) => errors[f]);
    const node = field ? document.getElementById(focusId(field)) : null;
    // Um campo composto (as Informações, o grupo de opções) leva o id no contêiner: o foco vai no primeiro
    // controle dele.
    if (node) (node.matches("input, textarea, select, button") ? node : node.querySelector<HTMLElement>("input, textarea, select, button"))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a tentativa barrada dispara; o resto é lido no render em que ela aconteceu
  }, [alert]);

  const patch = (next: Partial<MarketItemBody>) => setV((cur) => ({ ...cur, ...next }));
  const patchAction = (next: Partial<DigitalAction>) =>
    patch({ digital_action: { ...(v.digital_action ?? { kind: "coupon", group_id: "" }), ...next } });

  const errors = useMemo(() => itemErrors(v), [v]);
  /** Já escolheu um benefício digital? É o que separa os dois erros de `action`. */
  const groupPicked = v.digital_action != null;
  const shown = (field: ItemField) => (tried ? errors[field] : undefined);
  // O passo 3 só valida o benefício quando o item é digital; `itemErrors` já não acusa nada no item físico.
  const stepBad = (k: number) => STEP_FIELDS[k].some((field) => errors[field]);

  const go = (k: number) => {
    // Voltar para um passo já visto é livre; avançar valida o passo atual E os que ficam no caminho, como faz
    // "Criar grupo": clicar direto no 3º botão da trilha não pode deixar o 2º por validar.
    if (k > step) {
      // Valida TODO passo antes do destino, não só os que ficam no caminho: é o que a referência faz com o
      // passo 0, e segura o dia em que um controle de um passo escrever campo de outro.
      const bad = STEP_FIELDS.findIndex((_, i) => i < k && stepBad(i));
      if (bad !== -1) {
        setTried(true);
        setStep(bad);
        alertStep.current = bad;
        setAlert((n) => n + 1);
        return;
      }
    }
    setTried(false);
    setStep(k);
  };

  const save = async () => {
    setTried(true);
    if (saving) return;
    // Defesa: hoje nenhum controle de um passo escreve campo validado por outro, e `go` barra todo avanço, então
    // chegar aqui com um passo anterior ruim é impossível. Quem quebrar essa invariante cai neste desvio.
    const failing = STEP_FIELDS.findIndex((_, k) => stepBad(k));
    if (failing !== -1) {
      setStep(failing);
      alertStep.current = failing;
      setAlert((n) => n + 1);
      adminToast.error("Corrija os campos destacados antes de continuar.");
      return;
    }
    const body: MarketItemBody = {
      ...v,
      title: v.title.trim(),
      short_description: v.short_description.trim(),
      about: v.about.trim(),
      details: v.details.filter((d) => d.label.trim() && d.value.trim()),
      digital_action: v.kind === "digital" ? v.digital_action : null,
    };
    try {
      if (item) await update.mutateAsync({ id: item.id, body });
      else await create.mutateAsync(body);
      adminToast.success(item ? "Item salvo" : "Item criado");
      onClose();
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível salvar o item."));
    }
  };

  const last = step === STEPS.length - 1;

  // O rodapé é propriedade da peça do kit: a secundária primeiro, a ação principal por último.
  /* O plano já gravado no item entra na lista mesmo que o catálogo não o traga — plano desativado, ou catálogo
     que não carregou. Sem isso a escolha atual sumiria da tela e o primeiro clique a trocaria sem querer. */
  const planOptions = useMemo(() => {
    const rows = (plans.data ?? []).map((plan) => ({ code: plan.code, name: plan.name }));
    return rows.some((plan) => plan.code === v.min_plan) ? rows : [{ code: v.min_plan, name: itemPlanLabel(v.min_plan, rows) }, ...rows];
  }, [plans.data, v.min_plan]);

  const footer = (
    <>
      {step ? (
        <button type="button" className="btn out" onClick={() => go(step - 1)} disabled={saving}>
          <I n="back" cls="sm" />
          Voltar
        </button>
      ) : null}
      {last ? (
        <button type="button" className="btn" onClick={() => void save()} disabled={saving}>
          <I n="check" cls="sm" />
          {saving ? "Salvando…" : item ? "Salvar alterações" : "Criar item"}
        </button>
      ) : (
        <button type="button" className="btn" onClick={() => go(step + 1)} disabled={saving}>
          Continuar
          <I n="chev" cls="sm" />
        </button>
      )}
    </>
  );

  return (
    <AdminDialog
      open
      onClose={onClose}
      title={item ? "Editar item" : "Novo item"}
      // A frase do passo era um `<small>` no rodapé, longe do título que ela explica. Aqui ela é a descrição do
      // diálogo, que a peça do kit liga ao painel por `aria-describedby`.
      description={STEPS[step][1]}
      size="lg"
      busy={saving}
      dirty={dirty}
      footer={footer}
    >
      <div className="adm-hp-itemdlg">
        {/* A faixa de passos fica como os 5 irmãos em passos do Admin a escrevem: o kit não tem uma. */}
        <div
          className="sh-seg lvf-sg"
          role="group"
          aria-label="Passos do item"
          style={{ gridTemplateColumns: `repeat(${STEPS.length}, 1fr)` }}
        >
          {STEPS.map(([title], k) => (
            <button
              key={title}
              type="button"
              className={`${step === k ? "on" : ""} ${k < step ? "dn" : ""}`}
              aria-current={step === k ? "step" : undefined}
              disabled={saving}
              onClick={() => go(k)}
            >
              <span>{k < step ? <I n="check" cls="sm" /> : k + 1}</span>
              {title}
            </button>
          ))}
        </div>

        <div className="adm-hp-itemdlg-m">
          <div className="adm-hp-itemdlg-f swp" key={step}>
                {step === 0 ? (
                  <>
                    <div className="adm-field">
                      <label htmlFor={ids.title}>
                        Título
                      </label>
                      <input
                        id={ids.title}
                        className="adm-input"
                        placeholder="Ex.: Camiseta Hype"
                        value={v.title}
                        maxLength={80}
                        data-adm-autofocus
                        autoComplete="off"
                        aria-invalid={shown("title") ? true : undefined}
                        aria-describedby={shown("title") ? `${ids.title}-err` : undefined}
                        onChange={(event) => patch({ title: event.target.value })}
                      />
                      {shown("title") ? (
                        <div className="adm-field-foot">
                          <span id={`${ids.title}-err`} data-error="true">
                            {shown("title")}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="adm-field">
                      <label htmlFor={ids.short}>
                        Descrição curta
                      </label>
                      <input
                        id={ids.short}
                        className="adm-input"
                        placeholder="Uma frase que explica o item"
                        value={v.short_description}
                        maxLength={140}
                        autoComplete="off"
                        aria-invalid={shown("short_description") ? true : undefined}
                        aria-describedby={shown("short_description") ? `${ids.short}-err` : undefined}
                        onChange={(event) => patch({ short_description: event.target.value })}
                      />
                      {shown("short_description") ? (
                        <div className="adm-field-foot">
                          <span id={`${ids.short}-err`} data-error="true">
                            {shown("short_description")}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="adm-field">
                      <span className="adm-hp-field-lab" id={`${ids.title}-kind`}>
                        Tipo do item
                      </span>
                      <div
                        className="n4o adm-hp-opts"
                        role="group"
                        aria-labelledby={`${ids.title}-kind`}
                        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}
                      >
                        {KINDS.map((option) => (
                          <button
                            key={option.key}
                            type="button"
                            className={`n4oc ${v.kind === option.key ? "on" : ""}`}
                            aria-pressed={v.kind === option.key}
                            onClick={() => patch({ kind: option.key })}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                      <div className="adm-field-foot">
                          <span>{KINDS.find((option) => option.key === v.kind)?.hint}</span>
                        </div>
                    </div>

                    {/* O custo é um número de até 4 dígitos: esticado na coluna inteira lê como barra, não campo. */}
                    <div className="adm-field adm-hp-short">
                      <label htmlFor={ids.cost}>
                        Custo em Hype Points
                      </label>
                      <input
                        id={ids.cost}
                        className="adm-input"
                        inputMode="numeric"
                        value={v.cost_points}
                        autoComplete="off"
                        aria-invalid={shown("cost") ? true : undefined}
                        aria-describedby={shown("cost") ? `${ids.cost}-err` : `${ids.cost}-hint`}
                        onChange={(event) => patch({ cost_points: onlyDigits(event.target.value) })}
                      />
                      {shown("cost") ? (
                        <div className="adm-field-foot">
                          <span id={`${ids.cost}-err`} data-error="true">
                            {shown("cost")}
                          </span>
                        </div>
                      ) : (
                        <div className="adm-field-foot">
                          <span id={`${ids.cost}-hint`}>{v.kind === "physical" ? "O frete já está incluso nos pontos." : "Quantos pontos o criador gasta para resgatar."}</span>
                        </div>
                      )}
                    </div>
                  </>
                ) : null}

                {step === 1 ? (
                  <>
                    <div className="adm-field">
                      <span className="adm-hp-field-lab">Fotos</span>
                      <PhotoStrip images={v.images} onChange={(images) => patch({ images })} disabled={saving} />
                    </div>

                    <div className="adm-field">
                      <label htmlFor={ids.about}>
                        Sobre
                      </label>
                      <textarea
                        id={ids.about}
                        className="adm-input"
                        rows={3}
                        placeholder="Texto completo que aparece na tela do item."
                        value={v.about}
                        onChange={(event) => patch({ about: event.target.value })}
                      />
                    </div>

                    <div
                      className="adm-field"
                      id={ids.details}
                      role="group"
                      aria-labelledby={`${ids.details}-label`}
                      aria-describedby={shown("details") ? `${ids.details}-err` : undefined}
                    >
                      <span className="adm-hp-field-lab" id={`${ids.details}-label`}>
                        Informações
                      </span>
                      <DetailRows rows={v.details} kind={v.kind} onChange={(details) => patch({ details })} />
                      {shown("details") ? (
                        <div className="adm-field-foot">
                          <span id={`${ids.details}-err`} data-error="true">
                            {shown("details")}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    {v.kind === "digital" ? (
                      /* `e.action` tem dois textos. "Informe o grupo exclusivo" é do campo de texto, e quem o pinta é
                         `.adm-input[aria-invalid]`, do kit. "Escolha o benefício" é da escolha, e aí não existe campo
                         nenhum: o `bad` vai para o `n4o`, como no grupo de opções do desafio. */
                      <div className="adm-field">
                        <span className="adm-hp-field-lab" id={`${ids.group}-label`}>
                          O que o criador recebe
                        </span>
                        <div
                          id={`${ids.group}-opts`}
                          className={`n4o adm-hp-opts ${shown("action") && !groupPicked ? "bad" : ""}`}
                          role="group"
                          aria-labelledby={`${ids.group}-label`}
                          aria-describedby={shown("action") ? `${ids.group}-err` : undefined}
                          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}
                        >
                          {/* Sem benefício escolhido nenhum chip fica ligado: marcar "Cupom" por omissão diria que a
                              escolha já foi feita enquanto o erro pede que ela seja feita. */}
                          {DIGITAL_ACTIONS.map((action) => (
                            <button
                              key={action.key}
                              type="button"
                              className={`n4oc ${v.digital_action?.kind === action.key ? "on" : ""}`}
                              aria-pressed={v.digital_action?.kind === action.key}
                              onClick={() => patchAction({ kind: action.key })}
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                        {v.digital_action?.kind === "exclusive_group" ? (
                          <input
                            id={ids.group}
                            className="adm-input"
                            placeholder="Identificador do grupo"
                            value={v.digital_action.group_id}
                            autoComplete="off"
                            aria-label="Grupo exclusivo"
                            aria-invalid={shown("action") ? true : undefined}
                            aria-describedby={shown("action") ? `${ids.group}-err` : undefined}
                            onChange={(event) => patchAction({ group_id: event.target.value })}
                          />
                        ) : (
                          <div className="adm-field-foot">
                          <span>Os códigos ficam no estoque do item: salve e use <b>Códigos</b>, no menu do item, para colar a
                            lista. Cada resgate consome um código.</span>
                        </div>
                        )}
                        {shown("action") ? (
                          <div className="adm-field-foot">
                            <span id={`${ids.group}-err`} data-error="true">
                              {shown("action")}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="adm-2col">
                      <div className="adm-field">
                        {/* Ligado o "ilimitado", o campo some: aí o rótulo é só um título, não um `label` apontando
                            para um id que não está na página. */}
                        {v.stock !== null ? (
                          <label htmlFor={ids.stock}>
                            Estoque
                          </label>
                        ) : (
                          <span className="adm-hp-field-lab">Estoque</span>
                        )}
                        {v.stock !== null ? (
                          <input
                            id={ids.stock}
                            className="adm-input"
                            inputMode="numeric"
                            value={v.stock}
                            autoComplete="off"
                            aria-invalid={shown("stock") ? true : undefined}
                            aria-describedby={shown("stock") ? `${ids.stock}-err` : undefined}
                            onChange={(event) => patch({ stock: onlyDigits(event.target.value) })}
                          />
                        ) : null}
                        <div className="lvf-sw">
                          <div>
                            <b>Estoque ilimitado</b>
                            <small>O item nunca esgota.</small>
                          </div>
                          <button
                            type="button"
                            className={`tgl ${v.stock === null ? "on" : ""}`}
                            role="switch"
                            aria-checked={v.stock === null}
                            aria-label="Estoque ilimitado"
                            onClick={() => patch({ stock: v.stock === null ? 10 : null })}
                          >
                            <i />
                          </button>
                        </div>
                        {shown("stock") ? (
                          <div className="adm-field-foot">
                            <span id={`${ids.stock}-err`} data-error="true">
                              {shown("stock")}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      <div className="adm-field">
                        {v.per_creator_limit !== null ? (
                          <label htmlFor={ids.limit}>
                            Limite por criador
                          </label>
                        ) : (
                          <span className="adm-hp-field-lab">Limite por criador</span>
                        )}
                        {v.per_creator_limit !== null ? (
                          <input
                            id={ids.limit}
                            className="adm-input"
                            inputMode="numeric"
                            value={v.per_creator_limit}
                            autoComplete="off"
                            aria-invalid={shown("limit") ? true : undefined}
                            aria-describedby={shown("limit") ? `${ids.limit}-err` : undefined}
                            onChange={(event) => patch({ per_creator_limit: onlyDigits(event.target.value) })}
                          />
                        ) : null}
                        <div className="lvf-sw">
                          <div>
                            <b>Sem limite por criador</b>
                            <small>O mesmo criador resgata quantas vezes quiser.</small>
                          </div>
                          <button
                            type="button"
                            className={`tgl ${v.per_creator_limit === null ? "on" : ""}`}
                            role="switch"
                            aria-checked={v.per_creator_limit === null}
                            aria-label="Sem limite por criador"
                            onClick={() => patch({ per_creator_limit: v.per_creator_limit === null ? 1 : null })}
                          >
                            <i />
                          </button>
                        </div>
                        {shown("limit") ? (
                          <div className="adm-field-foot">
                            <span id={`${ids.limit}-err`} data-error="true">
                              {shown("limit")}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="adm-field">
                      <span className="adm-hp-field-lab" id={`${ids.stock}-plan`}>
                        Plano mínimo
                      </span>
                      <div
                        className="n4o adm-hp-opts"
                        role="group"
                        aria-labelledby={`${ids.stock}-plan`}
                        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}
                      >
                        {/* Enquanto o catálogo não chega, nenhum chip: o nome do plano mora nele, e mostrar o código
                            cru por um instante ("free" no lugar de "Free") seria feio sem ser mais verdadeiro. */}
                        {plans.isPending ? null : planOptions.map((plan) => (
                          <button
                            key={plan.code}
                            type="button"
                            className={`n4oc ${v.min_plan === plan.code ? "on" : ""}`}
                            aria-pressed={v.min_plan === plan.code}
                            onClick={() => patch({ min_plan: plan.code })}
                          >
                            {plan.name}
                          </button>
                        ))}
                      </div>
                      {plans.isPending ? (
                        <div className="adm-field-foot">
                          <span>Carregando os planos…</span>
                        </div>
                      ) : null}
                      {plans.isError ? (
                        <div className="adm-field-foot">
                          <span data-error="true">Não foi possível carregar os planos. Tente novamente.</span>
                        </div>
                      ) : null}
                    </div>

                    <div className="sh-c lvt-op">
                      {/* "Visibilidade" não cobre "Em destaque", que é posição no marketplace, não presença. */}
                      <h4>No marketplace</h4>
                      <div className="lvf-sw">
                        <div>
                          <b>Em destaque</b>
                          <small>Aparece no topo do marketplace.</small>
                        </div>
                        <button
                          type="button"
                          className={`tgl ${v.featured ? "on" : ""}`}
                          role="switch"
                          aria-checked={v.featured}
                          aria-label="Em destaque"
                          onClick={() => patch({ featured: !v.featured })}
                        >
                          <i />
                        </button>
                      </div>
                      <div className="lvf-sw">
                        <div>
                          <b>Item ativo</b>
                          <small>Desativado, o item não aparece no app.</small>
                        </div>
                        <button
                          type="button"
                          className={`tgl ${v.active ? "on" : ""}`}
                          role="switch"
                          aria-checked={v.active}
                          aria-label="Item ativo"
                          onClick={() => patch({ active: !v.active })}
                        >
                          <i />
                        </button>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>

          <aside className="adm-hp-itemdlg-pv" aria-label="Prévia do item">
            <small className="adm-hp-itemdlg-pl">Prévia no app</small>
            <ItemPreview draft={v} plans={plans.data} />
          </aside>
        </div>
      </div>
    </AdminDialog>
  );
}

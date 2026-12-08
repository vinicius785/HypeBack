import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { adminErrorMessage, adminToast } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useModalBehavior } from "@/hooks/admin/use-modal-behavior";
import { useMarketItemMutations } from "@/hooks/admin/use-admin-marketplace";
import {
  DIGITAL_ACTIONS,
  ITEM_PLAN_LABEL,
  type DigitalAction,
  type ItemPlan,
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

const PLANS: ItemPlan[] = ["free", "basic", "pro"];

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
  const saving = create.isPending || update.isPending;

  const dialogRef = useRef<HTMLElement>(null);
  const titleDomId = useId();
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

  useModalBehavior({ open: true, containerRef: dialogRef, onEscape: saving ? undefined : onClose });
  // O botão acionado fica desabilitado e o navegador larga o foco no `<body>`: traz de volta para o diálogo.
  useEffect(() => {
    if (!saving) return;
    const dialog = dialogRef.current;
    const active = document.activeElement;
    if (dialog && (!active || active === document.body || !dialog.contains(active) || (active as HTMLElement).matches?.(":disabled"))) dialog.focus();
  }, [saving]);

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

  return createPortal(
    <div className="pv">
      <div className="ovb on" aria-hidden="true" onClick={() => !saving && !dirty && onClose()} />
      <div className="ovw">
        <section
          ref={dialogRef}
          // `ntm ntw`: a receita dos dois diálogos em passos do Admin que já têm painel de prévia
          // (pop-up e notificação) — 1020px, corpo e painel de 320px lado a lado, que some abaixo de 960.
          className="ovd on wide lvfm ntm ntw adm-hp-dlg"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleDomId}
          aria-busy={saving ? true : undefined}
          tabIndex={-1}
        >
          <div className="sh-h cm-h">
            <div>
              <small>Marketplace</small>
              <h2 id={titleDomId}>{item ? "Editar item" : "Novo item"}</h2>
            </div>
            <button type="button" className="round" onClick={onClose} disabled={saving} aria-label="Fechar">
              <I n="x" cls="sm" />
            </button>
          </div>

          {/* `ntw-w` é a camada do meio da receita: os 3 irmãos que usam `ntw` a têm. Hoje o
              `.ovd.lvfm` faz o mesmo por ser flex-column, mas por coincidência de outro CSS. */}
          <div className="ntw-w">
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

            <div className="ntw-m">
              <div className="lvf-bd swp" key={step}>
                {step === 0 ? (
                  <>
                    <div className={`n4c ${shown("title") ? "bad" : ""}`}>
                      <label className="n4l" htmlFor={ids.title}>
                        Título
                      </label>
                      <input
                        id={ids.title}
                        className="cm-in"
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
                        <small className="nfe" id={`${ids.title}-err`}>
                          {shown("title")}
                        </small>
                      ) : null}
                    </div>

                    <div className={`n4c ${shown("short_description") ? "bad" : ""}`}>
                      <label className="n4l" htmlFor={ids.short}>
                        Descrição curta
                      </label>
                      <input
                        id={ids.short}
                        className="cm-in"
                        placeholder="Uma frase que explica o item"
                        value={v.short_description}
                        maxLength={140}
                        autoComplete="off"
                        aria-invalid={shown("short_description") ? true : undefined}
                        aria-describedby={shown("short_description") ? `${ids.short}-err` : undefined}
                        onChange={(event) => patch({ short_description: event.target.value })}
                      />
                      {shown("short_description") ? (
                        <small className="nfe" id={`${ids.short}-err`}>
                          {shown("short_description")}
                        </small>
                      ) : null}
                    </div>

                    <div className="n4c">
                      <span className="n4l" id={`${ids.title}-kind`}>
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
                      <small className="nfh">{KINDS.find((option) => option.key === v.kind)?.hint}</small>
                    </div>

                    {/* O custo é um número de até 4 dígitos: esticado na coluna inteira lê como barra, não campo. */}
                    <div className={`n4c adm-hp-short ${shown("cost") ? "bad" : ""}`}>
                      <label className="n4l" htmlFor={ids.cost}>
                        Custo em Hype Points
                      </label>
                      <input
                        id={ids.cost}
                        className="cm-in"
                        inputMode="numeric"
                        value={v.cost_points}
                        autoComplete="off"
                        aria-invalid={shown("cost") ? true : undefined}
                        aria-describedby={shown("cost") ? `${ids.cost}-err` : `${ids.cost}-hint`}
                        onChange={(event) => patch({ cost_points: onlyDigits(event.target.value) })}
                      />
                      {shown("cost") ? (
                        <small className="nfe" id={`${ids.cost}-err`}>
                          {shown("cost")}
                        </small>
                      ) : (
                        <small className="nfh" id={`${ids.cost}-hint`}>
                          {v.kind === "physical" ? "O frete já está incluso nos pontos." : "Quantos pontos o criador gasta para resgatar."}
                        </small>
                      )}
                    </div>
                  </>
                ) : null}

                {step === 1 ? (
                  <>
                    <div className="n4c">
                      <span className="n4l">Fotos</span>
                      <PhotoStrip images={v.images} onChange={(images) => patch({ images })} disabled={saving} />
                    </div>

                    <div className="n4c">
                      <label className="n4l" htmlFor={ids.about}>
                        Sobre
                      </label>
                      <textarea
                        id={ids.about}
                        className="cm-ta"
                        rows={3}
                        placeholder="Texto completo que aparece na tela do item."
                        value={v.about}
                        onChange={(event) => patch({ about: event.target.value })}
                      />
                    </div>

                    <div
                      className={`n4c ${shown("details") ? "bad" : ""}`}
                      id={ids.details}
                      role="group"
                      aria-labelledby={`${ids.details}-label`}
                      aria-describedby={shown("details") ? `${ids.details}-err` : undefined}
                    >
                      <span className="n4l" id={`${ids.details}-label`}>
                        Informações
                      </span>
                      <DetailRows rows={v.details} kind={v.kind} onChange={(details) => patch({ details })} />
                      {shown("details") ? (
                        <small className="nfe" id={`${ids.details}-err`}>
                          {shown("details")}
                        </small>
                      ) : null}
                    </div>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    {v.kind === "digital" ? (
                      /* `e.action` tem dois textos. "Informe o grupo exclusivo" é do campo de texto, e quem pinta é
                         `.pv .n4c.bad .cm-in`: o `bad` fica no `n4c`. "Escolha o benefício" é da escolha, e aí não
                         existe campo nenhum: o `bad` vai para o `n4o`, como no grupo de opções do desafio. */
                      <div className={`n4c ${shown("action") && groupPicked ? "bad" : ""}`}>
                        <span className="n4l" id={`${ids.group}-label`}>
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
                            className="cm-in"
                            placeholder="Identificador do grupo"
                            value={v.digital_action.group_id}
                            autoComplete="off"
                            aria-label="Grupo exclusivo"
                            aria-invalid={shown("action") ? true : undefined}
                            aria-describedby={shown("action") ? `${ids.group}-err` : undefined}
                            onChange={(event) => patchAction({ group_id: event.target.value })}
                          />
                        ) : (
                          <small className="nfh">
                            Os códigos ficam no estoque do item: salve e use <b>Códigos</b>, no menu do item, para colar a
                            lista. Cada resgate consome um código.
                          </small>
                        )}
                        {shown("action") ? (
                          <small className="nfe" id={`${ids.group}-err`}>
                            {shown("action")}
                          </small>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="adm-2col">
                      <div className={`n4c ${shown("stock") ? "bad" : ""}`}>
                        {/* Ligado o "ilimitado", o campo some: aí o rótulo é só um título, não um `label` apontando
                            para um id que não está na página. */}
                        {v.stock !== null ? (
                          <label className="n4l" htmlFor={ids.stock}>
                            Estoque
                          </label>
                        ) : (
                          <span className="n4l">Estoque</span>
                        )}
                        {v.stock !== null ? (
                          <input
                            id={ids.stock}
                            className="cm-in"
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
                          <small className="nfe" id={`${ids.stock}-err`}>
                            {shown("stock")}
                          </small>
                        ) : null}
                      </div>

                      <div className={`n4c ${shown("limit") ? "bad" : ""}`}>
                        {v.per_creator_limit !== null ? (
                          <label className="n4l" htmlFor={ids.limit}>
                            Limite por criador
                          </label>
                        ) : (
                          <span className="n4l">Limite por criador</span>
                        )}
                        {v.per_creator_limit !== null ? (
                          <input
                            id={ids.limit}
                            className="cm-in"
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
                          <small className="nfe" id={`${ids.limit}-err`}>
                            {shown("limit")}
                          </small>
                        ) : null}
                      </div>
                    </div>

                    <div className="n4c">
                      <span className="n4l" id={`${ids.stock}-plan`}>
                        Plano mínimo
                      </span>
                      <div
                        className="n4o adm-hp-opts"
                        role="group"
                        aria-labelledby={`${ids.stock}-plan`}
                        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}
                      >
                        {PLANS.map((plan) => (
                          <button
                            key={plan}
                            type="button"
                            className={`n4oc ${v.min_plan === plan ? "on" : ""}`}
                            aria-pressed={v.min_plan === plan}
                            onClick={() => patch({ min_plan: plan })}
                          >
                            {ITEM_PLAN_LABEL[plan]}
                          </button>
                        ))}
                      </div>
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

              <aside className="ntw-pv" aria-label="Prévia do item">
                <small className="ntw-pl">Prévia no app</small>
                <ItemPreview draft={v} />
              </aside>
            </div>
          </div>

          <div className="cm-f">
            {step ? (
              <button type="button" className="btn out" onClick={() => go(step - 1)} disabled={saving}>
                <I n="back" cls="sm" />
                Voltar
              </button>
            ) : (
              <small>{STEPS[0][1]}</small>
            )}
            <span style={{ flex: 1 }} />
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
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { adminErrorMessage, adminToast } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useModalBehavior } from "@/hooks/admin/use-modal-behavior";
import { useChallengeMutations } from "@/hooks/admin/use-admin-challenges";
import { formatInt } from "@/lib/admin/format";
import {
  CHALLENGE_ICONS,
  CHALLENGE_METRICS,
  CHALLENGE_REDEEM_DAYS,
  CHALLENGE_REWARD_CAP,
  metricOf,
  type Challenge,
  type ChallengeBody,
} from "@/shared/hype-points.types";

import { ChallengePreview } from "./challenge-preview";
import {
  CHALLENGE_ICON_LABEL,
  type ChallengeField,
  challengeErrors,
  dateOnly,
  EMPTY_CHALLENGE,
  redeemDeadline,
  toInput,
} from "./challenge-utils";

import "@/styles/admin-hype-points.css";

const STEPS: [string, string][] = [
  ["O desafio", "Nome, descrição e ícone"],
  ["A regra", "O que conta, a meta e o prêmio"],
  ["Quando e mais", "Período, texto e passos"],
];

/** Campos que cada passo valida antes de deixar continuar. */
const STEP_FIELDS: ChallengeField[][] = [
  ["title", "description"],
  ["metric", "target", "reward"],
  ["starts_at", "ends_at"],
];

/**
 * "Novo desafio" e "Editar desafio", em três passos — o desafio, a regra, quando e mais —, no mesmo esqueleto de
 * "Criar grupo", dos pop-ups e das notificações.
 *
 * Gravando, Esc, o fundo e o botão de fechar não fecham, e os botões de passo ficam desabilitados. Com algo
 * mexido, o clique no fundo não fecha (Esc e "Fechar" continuam fechando). O passo atual é anunciado
 * (`aria-current="step"`), e "Continuar" com erro fica no passo em vez de avançar.
 */
export function ChallengeDialog({ challenge, onClose }: { challenge?: Challenge; onClose: () => void }) {
  const { create, update } = useChallengeMutations();
  const saving = create.isPending || update.isPending;

  const dialogRef = useRef<HTMLElement>(null);
  const titleDomId = useId();
  const ids = {
    title: useId(),
    description: useId(),
    metric: useId(),
    target: useId(),
    reward: useId(),
    starts: useId(),
    ends: useId(),
    about: useId(),
    steps: useId(),
  };

  const base: ChallengeBody = challenge
    ? { ...challenge, starts_at: toInput(challenge.starts_at), ends_at: toInput(challenge.ends_at) }
    : EMPTY_CHALLENGE;
  const [v, setV] = useState<ChallengeBody>(base);
  const [steps, setSteps] = useState(base.steps.join("\n"));
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(0);

  const baseline = useRef(JSON.stringify({ base, steps: base.steps.join("\n") }));
  const dirty = JSON.stringify({ base: v, steps }) !== baseline.current;

  // Onde o foco cai para cada campo com problema. É pelo CAMPO, na ordem declarada em `STEP_FIELDS`, como faz
  // `focusFirstError` em "Criar grupo": a ordem dos controles dentro da caixa não é a ordem dos campos.
  const focusId = (field: ChallengeField) =>
    field === "title" ? ids.title
    : field === "description" ? ids.description
    : field === "metric" ? `${ids.metric}-opts`
    : field === "target" ? ids.target
    : field === "reward" ? ids.reward
    : field === "starts_at" ? ids.starts
    : ids.ends;

  // Cada tentativa barrada incrementa `alert`, e o efeito abaixo roda depois do render — que é quando os campos
  // já estão no DOM. Sem isso o foco fica no "Continuar" e o leitor de tela não anuncia nada.
  const [alert, setAlert] = useState(0);
  const alertStep = useRef(0);
  useEffect(() => {
    if (!alert) return;
    const field = STEP_FIELDS[alertStep.current].find((f) => errors[f]);
    const node = field ? document.getElementById(focusId(field)) : null;
    // O grupo de opções leva o id no contêiner: o foco vai no primeiro botão dele.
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

  const patch = (next: Partial<ChallengeBody>) => setV((cur) => ({ ...cur, ...next }));
  const errors = useMemo(() => challengeErrors(v), [v]);
  const shown = (field: keyof typeof errors) => (tried ? errors[field] : undefined);
  const metric = metricOf(v.metric);
  const deadline = redeemDeadline(v.ends_at);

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
    const body: ChallengeBody = {
      ...v,
      title: v.title.trim(),
      description: v.description.trim(),
      about: v.about.trim(),
      steps: steps.split("\n").map((line) => line.trim()).filter(Boolean),
      unit: metric?.unit ?? v.unit,
      starts_at: new Date(`${v.starts_at}T00:00:00`).toISOString(),
      ends_at: new Date(`${v.ends_at}T23:59:59`).toISOString(),
    };
    try {
      if (challenge) await update.mutateAsync({ id: challenge.id, body });
      else await create.mutateAsync(body);
      adminToast.success(challenge ? "Desafio salvo" : "Desafio criado");
      onClose();
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível salvar o desafio."));
    }
  };

  // A unidade da métrica (`conteúdos`, `inscrições`) só existe no plural, e é ela que vai para a API: com meta 1 o
  // resumo sairia "1 conteúdos". O "×" diz quantas vezes sem concordar com nada; a unidade fica no rótulo da meta.
  const summary =
    metric && v.target >= 1 && v.reward_points >= 1
      ? `${metric.label} × ${formatInt(v.target)} = ${formatInt(v.reward_points)} pontos`
      : "Defina a ação, a meta e o prêmio.";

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
              <small>Hype Points</small>
              <h2 id={titleDomId}>{challenge ? "Editar desafio" : "Novo desafio"}</h2>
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
              aria-label="Passos do desafio"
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
                        placeholder="Ex.: Envie 3 conteúdos no mês"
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

                    <div className={`n4c ${shown("description") ? "bad" : ""}`}>
                      <label className="n4l" htmlFor={ids.description}>
                        Descrição
                      </label>
                      <input
                        id={ids.description}
                        className="cm-in"
                        placeholder="Uma frase que explica o desafio"
                        value={v.description}
                        maxLength={140}
                        autoComplete="off"
                        aria-invalid={shown("description") ? true : undefined}
                        aria-describedby={shown("description") ? `${ids.description}-err` : undefined}
                        onChange={(event) => patch({ description: event.target.value })}
                      />
                      {shown("description") ? (
                        <small className="nfe" id={`${ids.description}-err`}>
                          {shown("description")}
                        </small>
                      ) : null}
                    </div>

                    <div className="n4c">
                      <span className="n4l" id={`${ids.title}-icon`}>
                        Ícone do cartão
                      </span>
                      <div
                        className="n4o adm-hp-opts"
                        role="group"
                        aria-labelledby={`${ids.title}-icon`}
                        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(64px, 1fr))" }}
                      >
                        {CHALLENGE_ICONS.map((icon) => (
                          <button
                            key={icon}
                            type="button"
                            className={`n4oc ${v.icon === icon ? "on" : ""}`}
                            aria-pressed={v.icon === icon}
                            aria-label={CHALLENGE_ICON_LABEL[icon] ?? icon}
                            title={CHALLENGE_ICON_LABEL[icon] ?? icon}
                            onClick={() => patch({ icon })}
                          >
                            <I n={icon} cls="sm" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}

                {step === 1 ? (
                  <>
                    {/* O `bad` vai no `n4o`, não no `n4c`: a regra que pinta a borda vermelha de um grupo de opções
                        é `.pv .n4o.bad`, como faz o assistente de campanha. */}
                    <div className="n4c">
                      <span className="n4l" id={`${ids.metric}-label`}>
                        O que conta
                      </span>
                      <div
                        id={`${ids.metric}-opts`}
                        className={`n4o adm-hp-opts ${shown("metric") ? "bad" : ""}`}
                        role="group"
                        aria-labelledby={`${ids.metric}-label`}
                        aria-describedby={shown("metric") ? `${ids.metric}-err` : undefined}
                        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}
                      >
                        {CHALLENGE_METRICS.map((option) => (
                          <button
                            key={option.key}
                            type="button"
                            className={`n4oc ${v.metric === option.key ? "on" : ""}`}
                            aria-pressed={v.metric === option.key}
                            onClick={() => patch({ metric: option.key })}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                      <small className="nfh">
                        {metric ? metric.hint : "Só aparecem ações que a plataforma já registra."}
                      </small>
                      {shown("metric") ? (
                        <small className="nfe" id={`${ids.metric}-err`}>
                          {shown("metric")}
                        </small>
                      ) : null}
                    </div>

                    <div className="adm-2col">
                      <div className={`n4c ${shown("target") ? "bad" : ""}`}>
                        <label className="n4l" htmlFor={ids.target}>
                          {metric ? `Meta (${metric.unit})` : "Meta"}
                        </label>
                        <input
                          id={ids.target}
                          className="cm-in"
                          inputMode="numeric"
                          value={v.target}
                          autoComplete="off"
                          aria-invalid={shown("target") ? true : undefined}
                          aria-describedby={shown("target") ? `${ids.target}-err` : undefined}
                          onChange={(event) => patch({ target: Number.parseInt(event.target.value.replace(/\D/g, ""), 10) || 0 })}
                        />
                        {shown("target") ? (
                          <small className="nfe" id={`${ids.target}-err`}>
                            {shown("target")}
                          </small>
                        ) : null}
                      </div>

                      <div className={`n4c ${shown("reward") ? "bad" : ""}`}>
                        <label className="n4l" htmlFor={ids.reward}>
                          Prêmio em pontos
                        </label>
                        <input
                          id={ids.reward}
                          className="cm-in"
                          inputMode="numeric"
                          value={v.reward_points}
                          autoComplete="off"
                          aria-invalid={shown("reward") ? true : undefined}
                          aria-describedby={shown("reward") ? `${ids.reward}-err` : `${ids.reward}-hint`}
                          onChange={(event) => patch({ reward_points: Number.parseInt(event.target.value.replace(/\D/g, ""), 10) || 0 })}
                        />
                        {shown("reward") ? (
                          <small className="nfe" id={`${ids.reward}-err`}>
                            {shown("reward")}
                          </small>
                        ) : (
                          <small className="nfh" id={`${ids.reward}-hint`}>
                            O prêmio vai até {formatInt(CHALLENGE_REWARD_CAP)} pontos por período.
                          </small>
                        )}
                      </div>
                    </div>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    <div className="adm-2col">
                      <div className={`n4c ${shown("starts_at") ? "bad" : ""}`}>
                        <label className="n4l" htmlFor={ids.starts}>
                          Início
                        </label>
                        <input
                          id={ids.starts}
                          type="date"
                          className="cm-in"
                          value={v.starts_at}
                          aria-invalid={shown("starts_at") ? true : undefined}
                          aria-describedby={shown("starts_at") ? `${ids.starts}-err` : undefined}
                          onChange={(event) => patch({ starts_at: event.target.value })}
                        />
                        {shown("starts_at") ? (
                          <small className="nfe" id={`${ids.starts}-err`}>
                            {shown("starts_at")}
                          </small>
                        ) : null}
                      </div>

                      <div className={`n4c ${shown("ends_at") ? "bad" : ""}`}>
                        <label className="n4l" htmlFor={ids.ends}>
                          Fim
                        </label>
                        <input
                          id={ids.ends}
                          type="date"
                          className="cm-in"
                          value={v.ends_at}
                          aria-invalid={shown("ends_at") ? true : undefined}
                          aria-describedby={shown("ends_at") ? `${ids.ends}-err` : `${ids.ends}-hint`}
                          onChange={(event) => patch({ ends_at: event.target.value })}
                        />
                        {shown("ends_at") ? (
                          <small className="nfe" id={`${ids.ends}-err`}>
                            {shown("ends_at")}
                          </small>
                        ) : (
                          <small className="nfh" id={`${ids.ends}-hint`}>
                            {deadline
                              ? `Vale do primeiro ao último dia, no horário de Brasília. Depois do fim, o criador tem ${CHALLENGE_REDEEM_DAYS} dias para resgatar, até ${dateOnly(deadline.toISOString())}; passado o prazo, o prêmio expira.`
                              : `Vale do primeiro ao último dia, no horário de Brasília. Depois do fim, o criador tem ${CHALLENGE_REDEEM_DAYS} dias para resgatar; passado o prazo, o prêmio expira.`}
                          </small>
                        )}
                      </div>
                    </div>

                    <div className="n4c">
                      <label className="n4l" htmlFor={ids.about}>
                        Sobre
                      </label>
                      <textarea
                        id={ids.about}
                        className="cm-ta"
                        rows={3}
                        placeholder="Regras e detalhes do desafio."
                        value={v.about}
                        onChange={(event) => patch({ about: event.target.value })}
                      />
                    </div>

                    <div className="n4c">
                      <label className="n4l" htmlFor={ids.steps}>
                        Passos, um por linha
                      </label>
                      <textarea
                        id={ids.steps}
                        className="cm-ta"
                        rows={3}
                        placeholder={"Entre numa campanha\nGrave o conteúdo\nEnvie para aprovação"}
                        value={steps}
                        onChange={(event) => setSteps(event.target.value)}
                      />
                    </div>

                    <div className="sh-c lvt-op">
                      <h4>Visibilidade</h4>
                      <div className="lvf-sw">
                        <div>
                          <b>Desafio ativo</b>
                          <small>Desativado, o desafio não aparece no app.</small>
                        </div>
                        <button
                          type="button"
                          className={`tgl ${v.active ? "on" : ""}`}
                          role="switch"
                          aria-checked={v.active}
                          aria-label="Desafio ativo"
                          onClick={() => patch({ active: !v.active })}
                        >
                          <i />
                        </button>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>

              <aside className="ntw-pv" aria-label="Prévia do desafio">
                <small className="ntw-pl">Prévia no app</small>
                <ChallengePreview draft={v} />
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
            {/* O resumo da regra fica no rodapé a partir do 2º passo, como a live mostra a data agendada. */}
            {step ? (
              <small className="lvf-sum adm-hp-sum">
                <I n="trophy" cls="sm" />
                {summary}
              </small>
            ) : null}
            <span style={{ flex: 1 }} />
            {last ? (
              <button type="button" className="btn" onClick={() => void save()} disabled={saving}>
                <I n="check" cls="sm" />
                {saving ? "Salvando…" : challenge ? "Salvar alterações" : "Criar desafio"}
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

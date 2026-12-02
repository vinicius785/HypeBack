import { useId, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { adminErrorMessage, adminToast } from "@/components/admin/platform";
import {
  AccessPicker,
  CoverPicker,
  GroupCardPv,
  NameDescRules,
  OfficialSwitch,
  PvOverlay,
  useGroupForm,
} from "@/components/groups/pv-group";
import { I } from "@/components/prototype/ui";
import { useCreateGroup, useUploadGroupCover } from "@/hooks/use-groups";
import { addGroupMembersBulk } from "@/shared/services/groups";

import { GROUPS_TAB_SEARCH } from "./community-search";
import { CreatorPicker, failureLines } from "./creator-picker";

const STEPS: [string, string][] = [
  ["Detalhes", "Capa, nome e descrição"],
  ["Acesso", "Quem pode entrar"],
  ["Criadores", "Opcional: quem entra já na criação"],
];

/**
 * Diálogo "Criar grupo" (`/admin/groups/new`), em três passos: detalhes, acesso (qualquer criador, só por convite, nível ou HypePoints) e, opcional, os criadores que já entram. Abre por cima da aba Grupos.
 *
 * Gravando (upload da capa e criação), Esc, o fundo e o botão de fechar não fecham, e os botões de passo ficam
 * desabilitados. Com algo digitado ou escolhido, o clique no fundo não fecha (Esc e "Fechar" continuam fechando). O passo atual é anunciado
 * (`aria-current="step"`) e "Continuar" com erro leva o foco ao primeiro campo com problema.
 */
export function GroupNewDialog() {
  const navigate = useNavigate();
  const createMutation = useCreateGroup();
  const uploadCover = useUploadGroupCover();
  const f = useGroupForm();
  const [step, setStep] = useState(0);
  // Criadores marcados no terceiro passo (id → nome): entram logo depois de o grupo ser criado.
  const [picked, setPicked] = useState<Map<number, string>>(new Map());
  const titleId = useId();

  const isSubmitting = createMutation.isPending || uploadCover.isPending;
  // Volta para a aba Grupos (sem a busca, a Comunidade abriria no Feed).
  const close = () => {
    if (!isSubmitting) navigate({ to: "/admin/groups", search: GROUPS_TAB_SEARCH });
  };

  const step0Bad = !!(f.errors.name || f.errors.description || f.errors.rules);
  const step1Bad = !f.v.locked && !!(f.errors.level || f.errors.hype);

  const go = (k: number) => {
    // Avançar com erro num passo anterior: fica ali (ou volta para ele) e leva o foco ao campo.
    if (k > step && step0Bad) {
      f.setTried(true);
      f.focusFirstError();
      return;
    }
    if (k > 1 && step1Bad) {
      f.setTried(true);
      setStep(1);
      f.focusFirstError();
      return;
    }
    f.setTried(false);
    setStep(k);
  };

  const submit = async () => {
    f.setTried(true);
    if (Object.keys(f.errors).length > 0) {
      if (step0Bad) setStep(0);
      else if (step1Bad) setStep(1);
      f.focusFirstError();
      adminToast.error("Corrija os campos destacados antes de continuar.");
      return;
    }
    const values = f.payload();
    try {
      // Upload deferido: sobe a capa (se houver) ANTES de criar o grupo.
      let coverUrl: string | null = null;
      if (f.coverFile) {
        try {
          const uploaded = await uploadCover.mutateAsync(f.coverFile);
          coverUrl = uploaded.url;
        } catch {
          adminToast.warning("Não foi possível enviar a capa; criando sem ela.");
        }
      }
      const group = await createMutation.mutateAsync({
        name: values.name,
        description: values.description,
        cover_url: coverUrl,
        is_official: values.is_official,
        rules: values.rules,
        required_level: values.required_level,
        required_hype_points: values.required_hype_points,
        // Só vai quando o grupo nasce trancado: sem isso o corpo é o mesmo de sempre.
        ...(values.entry_locked ? { entry_locked: true } : {}),
      });
      adminToast.success("Grupo criado");
      // Quem foi marcado no terceiro passo entra agora. Se algum não entrar, o motivo aparece e a pessoa segue para o grupo.
      if (picked.size > 0) {
        try {
          const result = await addGroupMembersBulk(group.id, [...picked.keys()]);
          if (result.meta.joined > 0) {
            adminToast.success(`${result.meta.joined} ${result.meta.joined === 1 ? "criador adicionado" : "criadores adicionados"}.`);
          }
          const failed = failureLines(result, picked);
          if (failed.length > 0) adminToast.warning(`Não entraram: ${failed.join(" · ")}`);
        } catch (err) {
          adminToast.warning(`O grupo foi criado, mas não deu para adicionar os criadores: ${adminErrorMessage(err, "tente de novo na aba Participantes.")}`);
        }
      }
      navigate({ to: "/admin/groups/$groupId", params: { groupId: group.id } });
    } catch (err) {
      adminToast.error(adminErrorMessage(err, "Não foi possível criar o grupo."));
    }
  };

  const level = f.v.levelOn && !f.v.locked ? Number.parseInt(f.v.level, 10) || null : null;
  const hype = f.v.hypeOn && !f.v.locked ? Number.parseInt(f.v.hype, 10) || null : null;

  return (
    <PvOverlay onClose={close} busy={isSubmitting} dirty={f.dirty || picked.size > 0} className="wide lvfm ntw gpf" labelledBy={titleId}>
      <div className="sh-h cm-h">
        <div>
          <small>Comunidade</small>
          <h2 id={titleId}>Criar grupo</h2>
        </div>
        <button type="button" className="round" onClick={close} disabled={isSubmitting} aria-label="Fechar">
          <I n="x" cls="sm" />
        </button>
      </div>
      <div className="ntw-w">
        <div
          className="sh-seg lvf-sg gpx-fs"
          role="group"
          aria-label="Passos para criar o grupo"
          style={{ gridTemplateColumns: `repeat(${STEPS.length}, 1fr)` }}
        >
          {STEPS.map(([t], k) => (
            <button
              key={t}
              type="button"
              className={`${step === k ? "on" : ""} ${k < step ? "dn" : ""}`}
              aria-current={step === k ? "step" : undefined}
              disabled={isSubmitting}
              onClick={() => go(k)}
            >
              <span>{k < step ? <I n="check" cls="sm" /> : k + 1}</span>
              {t}
            </button>
          ))}
        </div>
        <div className="ntw-m">
          <div className="lvf-bd swp" key={step}>
            {step === 0 ? (
              <div className="gpx-s0">
                <CoverPicker f={f} label="Capa do grupo" />
                <NameDescRules f={f} className="gpx-sf" autoFocusName />
              </div>
            ) : step === 1 ? (
              <>
                <AccessPicker f={f} />
                <div className="sh-c lvt-op">
                  <h4>Destaque</h4>
                  <OfficialSwitch f={f} />
                </div>
              </>
            ) : (
              <div className="gpx-s2">
                <p className="gpx-s2h">
                  {f.v.locked
                    ? "Como a entrada é só por convite, é aqui que você escolhe quem vai participar. Dá para adicionar mais depois."
                    : "Quer que alguns criadores já entrem? É opcional, e dá para adicionar mais depois."}
                </p>
                <CreatorPicker selected={picked} onChange={setPicked} disabled={isSubmitting} autoFocus={false} />
              </div>
            )}
          </div>
          <aside className="ntw-pv">
            <small className="ntw-pl">Como aparece no app</small>
            <GroupCardPv
              prev
              k={0}
              g={{
                name: f.v.name,
                description: f.v.description,
                cover: f.preview,
                official: f.v.official,
                level,
                hype,
                locked: f.v.locked,
                members: picked.size,
                posts: 0,
                archived: false,
              }}
            />
          </aside>
        </div>
      </div>
      <div className="cm-f">
        {step ? (
          <button type="button" className="btn out" onClick={() => go(step - 1)} disabled={isSubmitting}>
            <I n="back" cls="sm" />
            Voltar
          </button>
        ) : (
          <small>{STEPS[0][1]}</small>
        )}
        <span style={{ flex: 1 }} />
        {step === STEPS.length - 1 ? (
          <button type="button" className="btn" onClick={submit} disabled={isSubmitting}>
            <I n="check" cls="sm" />
            {isSubmitting ? "Criando…" : picked.size > 0 ? `Criar e adicionar ${picked.size}` : "Criar grupo"}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => go(step + 1)} disabled={isSubmitting}>
            Continuar
            <I n="chev" cls="sm" />
          </button>
        )}
      </div>
    </PvOverlay>
  );
}

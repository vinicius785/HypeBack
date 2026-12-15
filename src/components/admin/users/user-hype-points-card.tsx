import { useEffect, useState, type ReactNode } from "react";

import { AdminConfirmDialog, AdminSection, adminErrorMessage, adminToast, type AdminActionMenuItem, type AdminConfirmValues } from "@/components/admin/platform";
import { useGrantHypePoints } from "@/hooks/admin/use-admin-hype-points";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { formatInt } from "@/lib/admin/format";
import { ADMIN_HYPE_POINTS_GRANT_VALUES, type AdminHypePointsGrantValue } from "@/shared/admin-platform.types";

import { userKindText } from "./admin-users-format";

import "@/styles/admin-users.css";

/** Por que esta conta não pode receber. `null` = pode. */
export type HypePointsBlockedReason = "suspended" | "deleted" | null;

/** A regra da cortesia, numa frase. Vive nos dois lugares: no cartão da ficha e dentro do diálogo — assim o
 *  botão sozinho, no rodapé do chamado, não deixa a explicação para trás. */
const EXPLICACAO = "Envie Hype Points de cortesia. Fica registrado quem enviou e por quê, e a pessoa vê o crédito no extrato dela.";

const BLOCKED_TEXT: Record<Exclude<HypePointsBlockedReason, null>, string> = {
  // o mesmo texto que a API devolve no 409, para a pessoa não ler duas versões da mesma coisa
  suspended: "Esta conta está suspensa e não pode receber Hype Points. Reative a conta para enviar.",
  // a exclusão zera o saldo no banco: creditar aqui não chegaria a ninguém
  deleted: "Esta conta foi excluída e não recebe Hype Points.",
};

interface UserHypePointsCardProps {
  userId: number;
  /** Nome de quem recebe, para o título do diálogo. */
  name: string;
  /**
   * `creator`, `brand`… — vira a linha pequena acima do título, como no cartão de plano. Opcional porque o
   * ticket de suporte não traz o tipo de quem pediu: `requester` só tem id, nome e contato.
   */
  kind?: string;
  /** Conta que a API recusaria: a tela nem oferece a ação, e diz por quê. */
  blocked?: HypePointsBlockedReason;
  /**
   * `"section"` (padrão) é o cartão com título e explicação, como na ficha da pessoa. `"bare"` é só o botão,
   * para quem já tem onde pôr ações — o rodapé do chamado de suporte. A explicação não se perde: ela é a
   * primeira coisa dentro do diálogo que o botão abre, lida na hora de usar em vez de ocupar a tela sempre.
   */
  variant?: "section" | "bare";
}

/** Do próprio gancho: escrito à mão, poderia divergir dele sem ninguém ver. */
type GrantMutation = ReturnType<typeof useGrantHypePoints>;

/**
 * Enviar Hype Points de cortesia pelo Suporte: 25, 50 ou 100, com motivo obrigatório.
 *
 * O bloco NÃO mostra saldo: `AdminUserDetail` não traz `hype_points` (o campo só existe na lista do painel de
 * Hype Points), e número que o servidor não manda não aparece inventado. O saldo que a tela mostra é o que
 * volta do crédito, no aviso de sucesso — nunca uma soma feita aqui.
 *
 * A mutação vive AQUI, e não no diálogo, de propósito: a `Idempotency-Key` mora num `useRef` dentro de
 * `useAdminMutation`, então um diálogo que desmonta levaria a chave junto. Se o envio falhasse com desfecho
 * desconhecido (a resposta se perdeu, mas o servidor gravou) e a pessoa fechasse e reabrisse para tentar de
 * novo, a chave nova viraria um SEGUNDO crédito. Montada no cartão, a chave sobrevive a fechar e reabrir.
 */
export function UserHypePointsCard({ userId, name, kind, blocked = null, variant = "section" }: UserHypePointsCardProps) {
  const capabilities = useAdminCapabilities();
  const canSend = capabilities.can("support.manage");
  const grant = useGrantHypePoints(userId);
  const [open, setOpen] = useState(false);

  // A conta ficou bloqueada com o diálogo aberto: ele sai da tela pela condição lá embaixo, mas `open` seguiria
  // `true` para sempre — e reativar a conta depois faria o diálogo RESSURGIR sozinho, vazio e roubando o foco.
  useEffect(() => {
    if (blocked) setOpen(false);
  }, [blocked]);

  if (!canSend) return null;

  /* O `!blocked` aqui é a dupla do efeito acima, e as duas precisam existir: o efeito só roda DEPOIS da
     renderização, então sem esta condição haveria um quadro em que o diálogo ainda aparece sobre uma conta
     já bloqueada — montando e desmontando a trava de foco e de rolagem à toa. Não tem teste próprio: o
     comportamento que dá para observar é o mesmo com ou sem ela (apagá-la deixa a suíte verde). Não apague. */
  const dialog =
    open && !blocked ? <SendDialog grant={grant} name={name} kind={kind} onClose={() => setOpen(false)} /> : null;

  const button = (
    <button
      type="button"
      className={variant === "bare" ? "btn" : "btn adm-btn-sm"}
      disabled={blocked !== null}
      /* Sem o cartão não há onde escrever o motivo ao lado do botão: ele vai no `title`, o mesmo texto que o
         cartão mostraria. É uma rede, não a solução — `title` não alcança teclado nem leitor de tela. Hoje não
         chega a rodar: o único uso de `bare` é o rodapé do chamado de suporte, que não passa `blocked` porque
         o chamado não traz a situação da conta de quem pediu. Se um dia passar, isto aqui precisa virar texto
         de verdade ao lado do botão. */
      title={blocked && variant === "bare" ? BLOCKED_TEXT[blocked] : undefined}
      onClick={() => setOpen(true)}
    >
      Enviar Hype Points
    </button>
  );

  if (variant === "bare") {
    return (
      <>
        {button}
        {dialog}
      </>
    );
  }

  return (
    <AdminSection title="Hype Points">
      <div className="adm-users-hp">
        <p className="adm-users-hp-text">
          {blocked
            ? BLOCKED_TEXT[blocked]
            : EXPLICACAO}
        </p>
        {button}
      </div>
      {dialog}
    </AdminSection>
  );
}

/**
 * O mesmo envio, como item de um menu de ações já existente (o "Mais" da ficha) em vez de cartão próprio.
 *
 * É um gancho, e não um componente, por causa da `Idempotency-Key`: ela mora num `useRef` dentro de
 * `useAdminMutation`, então precisa viver em quem NÃO desmonta ao fechar o diálogo. Chamado de dentro do
 * componente das ações, a chave sobrevive a fechar e reabrir — e uma resposta perdida não vira um segundo
 * crédito quando a pessoa tenta de novo.
 *
 * A conta bloqueada não some do menu: o item fica lá, desabilitado, com o motivo embaixo — que o leitor de
 * tela alcança, ao contrário do `title` do botão.
 */
export function useHypePointsGrantAction({
  userId,
  name,
  kind,
  blocked = null,
}: {
  userId: number;
  name: string;
  kind?: string;
  blocked?: HypePointsBlockedReason;
}): { item: AdminActionMenuItem | null; dialog: ReactNode } {
  const capabilities = useAdminCapabilities();
  const canSend = capabilities.can("support.manage");
  const grant = useGrantHypePoints(userId);
  const [open, setOpen] = useState(false);

  // mesma dupla do cartão: a conta bloqueada com o diálogo aberto não pode fazê-lo ressurgir ao reativar
  useEffect(() => {
    if (blocked) setOpen(false);
  }, [blocked]);

  if (!canSend) return { item: null, dialog: null };

  return {
    item: {
      id: "hype-points",
      label: "Enviar Hype Points",
      // com ícone porque o vizinho ("Excluir conta") tem um: sem ele os dois rótulos ficam desalinhados
      icon: "send",
      onSelect: () => setOpen(true),
      disabled: blocked !== null,
      disabledReason: blocked ? BLOCKED_TEXT[blocked] : undefined,
    },
    dialog: open && !blocked ? <SendDialog grant={grant} name={name} kind={kind} onClose={() => setOpen(false)} /> : null,
  };
}

function SendDialog({ grant, name, kind, onClose }: { grant: GrantMutation; name: string; kind?: string; onClose: () => void }) {
  const [points, setPoints] = useState<AdminHypePointsGrantValue | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirm = async ({ reason }: AdminConfirmValues) => {
    if (points === null) return;
    setError(null);
    try {
      // `balance` é o saldo depois do crédito, lido do banco pela API: o aviso mostra esse número, e não
      // um "saldo + 25" calculado aqui, que estaria errado se outra coisa tivesse mexido no saldo.
      const result = await grant.mutateAsync({ points, reason });
      adminToast.success(`${result.points} Hype Points enviados. Saldo agora: ${formatInt(result.balance)}.`);
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível enviar os Hype Points. Tente novamente."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={kind ? `${userKindText(kind)} · ${name}` : name}
      title="Enviar Hype Points"
      description={EXPLICACAO}
      confirmLabel={points === null ? "Enviar Hype Points" : `Enviar ${points} Hype Points`}
      pendingLabel="Enviando…"
      pending={grant.isPending}
      error={error}
      confirmDisabled={points === null}
      dirty={points !== null}
      reason={{ placeholder: "Explique por que esta pessoa está recebendo os Hype Points" }}
      onConfirm={confirm}
      onClose={onClose}
    >
      <fieldset className="adm-field adm-users-hp-vals" disabled={grant.isPending}>
        <legend>Quantos Hype Points?</legend>
        <div className="adm-users-hp-grid" role="radiogroup" aria-label="Quantidade de Hype Points">
          {ADMIN_HYPE_POINTS_GRANT_VALUES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={points === value}
              className="adm-users-hp-val"
              data-on={points === value ? "true" : undefined}
              onClick={() => setPoints(value)}
            >
              {value}
            </button>
          ))}
        </div>
      </fieldset>
    </AdminConfirmDialog>
  );
}

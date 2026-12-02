import { I } from "@/components/prototype/ui";
import { WkModal } from "@/components/workspace-settings/wk-modal";
import type { FranchiseUnit } from "@/shared/services/franchise";

import "@/styles/franchise.css";
import "@/styles/team-dialogs.css";

interface Props {
  unit: FranchiseUnit;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

/** "Remover unidade": só a marca-mãe remove unidades da rede. A conta da unidade continua existindo; só deixa de fazer parte da rede. */
export function RemoveUnitDialog({ unit, pending, error = null, onClose, onConfirm }: Props) {
  return (
    <WkModal
      cls="wkm wki wkx"
      sub="Franquias"
      title="Remover unidade"
      bodyCls="wkm-b wkn-b"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={pending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={pending} onClick={onConfirm}>
            <I n="trash" cls="sm" />
            {pending ? "Removendo…" : "Remover da rede"}
          </button>
        </>
      }
    >
      <p className="fr-text">
        Remover <b>{unit.name}</b> ({unit.city}/{unit.state}) da rede?
      </p>
      <ul className="fr-bullets">
        <li>A rede deixa de ver as campanhas, o financeiro, a equipe e os relatórios da unidade.</li>
        <li>A conta da unidade continua existindo, com acesso de Marca, e o proprietário dela segue entrando com o mesmo login e senha.</li>
        <li>Para voltar à rede, a marca-mãe precisa cadastrar a unidade de novo.</li>
      </ul>
      {error ? (
        <p className="wkn-rd" role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
    </WkModal>
  );
}

import { useState } from "react";

import { I } from "@/components/prototype/ui";
import { WkModal } from "@/components/workspace-settings/wk-modal";
import { StatePicker } from "./state-picker";
import type { FranchiseCreateUnitInput } from "@/shared/services/franchise";

import "@/styles/franchise.css";
import "@/styles/team-dialogs.css";

const mail = (v: string) => /^\S+@\S+\.\S+$/.test(v);

interface Props {
  pending: boolean;
  /** Mensagem do último envio que falhou (ex.: já existe uma unidade com este nome). */
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: FranchiseCreateUnitInput) => void;
}

/** "Criar unidade": a marca-mãe cadastra a unidade da rede e convida o proprietário dela por e-mail. */
export function CreateUnitDialog({ pending, error = null, onClose, onSubmit }: Props) {
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);

  const nameBad = tried && name.trim().length < 2;
  const cityBad = tried && city.trim().length < 2;
  const stateBad = tried && !state;
  const emailBad = tried && !mail(email.trim());

  const submit = () => {
    setTried(true);
    if (name.trim().length < 2 || city.trim().length < 2 || !state || !mail(email.trim())) return;
    onSubmit({ name: name.trim(), city: city.trim(), state, owner_email: email.trim() });
  };

  return (
    <WkModal
      cls="wkm wki wkx"
      sub="Franquias"
      title="Criar unidade"
      bodyCls="wkm-b wkn-b"
      onClose={onClose}
      footer={
        <>
          <small>Acesso por e-mail</small>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn out" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={pending} onClick={submit}>
            <I n="plus" cls="sm" />
            {pending ? "Criando…" : "Criar unidade"}
          </button>
        </>
      }
    >
      <div className={`wkn-fd ${nameBad ? "bad" : ""}`}>
        <label htmlFor="fr-un-name">Nome da unidade</label>
        <input id="fr-un-name" placeholder="Ex.: Unidade Centro" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        {nameBad && <small>Informe o nome da unidade</small>}
      </div>
        <div className={`wkn-fd ${cityBad ? "bad" : ""}`}>
          <label htmlFor="fr-un-city">Cidade</label>
          <input id="fr-un-city" placeholder="Ex.: Campinas" value={city} autoComplete="off" onChange={(e) => setCity(e.target.value)} />
          {cityBad && <small>Informe a cidade</small>}
        </div>
        <div className={`wkn-fd ${stateBad ? "bad" : ""}`}>
          <label htmlFor="fr-un-uf">Estado</label>
          <StatePicker id="fr-un-uf" value={state} onChange={setState} invalid={stateBad} />
          {stateBad && <small>Escolha o estado</small>}
        </div>
      <div className={`wkn-fd ${emailBad ? "bad" : ""}`}>
        <label htmlFor="fr-un-mail">E-mail do proprietário</label>
        <input id="fr-un-mail" type="email" placeholder="proprietario@empresa.com" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
        {emailBad ? <small>Digite um e-mail válido</small> : <p className="wkn-rd">Quem será o proprietário da unidade. Ele recebe um e-mail para definir a senha, entra com login e senha e usa a plataforma como Marca, vendo só o que é da unidade dele.</p>}
      </div>
      {error ? (
        <p className="wkn-rd" role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
    </WkModal>
  );
}

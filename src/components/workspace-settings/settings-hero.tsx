import type { ReactNode } from "react";

import { getUploadUrl } from "@/lib/utils/api";

import "@/styles/settings.css";

interface HeroProps {
  name: string;
  photo?: string | null;
  isAgency: boolean;
  nicheName?: string;
  /** O seletor de seções (as abas), à direita da ilha. */
  children?: ReactNode;
}

/** A ilha escura do topo das Configurações (o mesmo padrão do Dashboard): o workspace à esquerda e as seções à direita. */
export function SettingsHero({ name, photo, isAgency, nicheName, children }: HeroProps) {
  const url = photo ? getUploadUrl(photo) : undefined;
  const line = [
    isAgency ? "Agência" : "Marca",
    nicheName,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="st-hero" aria-label="Resumo do workspace">
      <div className="st-hero-logo">{url ? <img src={url} alt="" /> : <span aria-hidden="true">{(name || "?").slice(0, 1).toUpperCase()}</span>}</div>
      <div className="st-hero-tx">
        <h2>{name}</h2>
        <p>{line}</p>
      </div>
      {children}
    </section>
  );
}

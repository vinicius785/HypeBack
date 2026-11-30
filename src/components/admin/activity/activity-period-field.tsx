import { useId, useState } from "react";

import { adminPeriodRangeError } from "@/components/admin/platform";
import { PERIOD_MAX_DAYS, PERIOD_PRESETS, type PeriodPresetId } from "@/components/admin/financial/financial-period";
import { formatDateRange } from "@/lib/admin/format";
import type { AdminDateRange } from "@/shared/admin-platform.types";

import "@/styles/admin-activity.css";

interface ActivityPeriodFieldProps {
  period: AdminDateRange;
  today: string;
  /** Atalho que descreve o período; `null` = intervalo personalizado. */
  preset: PeriodPresetId | null;
  onChange: (range: AdminDateRange) => void;
}

/**
 * O recorte de tempo dentro de "Filtros": os atalhos em pílulas (quebram de linha, cabem no painel) e, em "Personalizado", dois
 * campos de data. Só um intervalo válido (duas datas, na ordem, até hoje, no máximo 366 dias) é aplicado.
 */
export function ActivityPeriodField({ period, today, preset, onChange }: ActivityPeriodFieldProps) {
  const ids = { from: useId(), to: useId(), error: useId() };
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState<AdminDateRange>(period);
  const custom = customOpen || preset === null;
  const error = custom ? adminPeriodRangeError(draft, { max: today, maxDays: PERIOD_MAX_DAYS }) : null;

  const edit = (patch: Partial<AdminDateRange>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!adminPeriodRangeError(next, { max: today, maxDays: PERIOD_MAX_DAYS })) onChange(next);
  };

  return (
    <div className="adm-act-period">
      <div className="adm-act-period-pills" role="group" aria-label="Período">
        {PERIOD_PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="adm-act-pill"
            aria-pressed={!custom && preset === item.id}
            onClick={() => {
              setCustomOpen(false);
              const range = item.range(today);
              setDraft(range);
              onChange(range);
            }}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          className="adm-act-pill"
          aria-pressed={custom}
          onClick={() => {
            setCustomOpen(true);
            setDraft(period);
          }}
        >
          Personalizado
        </button>
      </div>
      {custom ? (
        <div className="adm-act-period-dates">
          <div>
            <label htmlFor={ids.from}>De</label>
            <input
              id={ids.from}
              type="date"
              className="adm-input"
              value={draft.from}
              max={today}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ids.error : undefined}
              onChange={(event) => edit({ from: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor={ids.to}>Até</label>
            <input
              id={ids.to}
              type="date"
              className="adm-input"
              value={draft.to}
              max={today}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ids.error : undefined}
              onChange={(event) => edit({ to: event.target.value })}
            />
          </div>
          {error ? (
            <p id={ids.error} className="adm-act-period-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="adm-act-period-note">{formatDateRange(period)}</p>
      )}
    </div>
  );
}

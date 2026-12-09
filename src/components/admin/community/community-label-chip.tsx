import { labelColorStyle } from "@/lib/admin/label-colors";

/**
 * O chip da etiqueta onde quer que ela apareça: feed, comentários, Equipe e a prévia do cadastro.
 *
 * Existe porque a cor tem de ser a mesma nos quatro lugares. Antes era um `<span>` repetido, e
 * quatro cópias de uma regra de cor é como as telas começam a divergir.
 */
export function CommunityLabelChip({ label }: { label: { name: string; color?: string | null } }) {
  return (
    <span className="adm-com-chip" style={labelColorStyle(label.color)}>
      {label.name}
    </span>
  );
}

const frDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Barres quotidiennes d'une seule série : fines, arrondies en tête, grille discrète ; la valeur de chaque jour au survol. */
export function DailyBars<T extends { day: string }>({ title, unit, days, pick }: { title: string; unit: string; days: T[]; pick: (d: T) => number }) {
  const W = 600, H = 150, LEFT = 30, TOP = 10, BOTTOM = 22;
  const values = days.map(pick);
  const max = Math.max(1, ...values);
  const top = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const slot = (W - LEFT) / days.length;
  const y = (v: number) => TOP + (1 - v / top) * (H - TOP - BOTTOM);
  const total = values.reduce((n, v) => n + v, 0);
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{title}</span>
        <span className="text-xs text-muted">maximum {max} · moyenne {(total / Math.max(1, days.length)).toFixed(1).replace(".", ",")}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} sur ${days.length} jours : maximum ${max}`} className="mt-2 w-full">
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth={v === 0 ? 1.2 : 0.6} />
            <text x={LEFT - 6} y={y(v) + 3.5} textAnchor="end" className="fill-muted font-mono" fontSize="10">{v}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const v = values[i];
          const h = y(0) - y(v);
          return (
            <g key={d.day}>
              <title>{`${frDay(d.day)} : ${v} ${unit}`}</title>
              <rect x={LEFT + i * slot} y={TOP} width={slot} height={H - TOP - BOTTOM} fill="transparent" />
              {v > 0 && <rect x={LEFT + i * slot + 1.5} y={y(v)} width={slot - 3} height={Math.max(h, 2)} rx={Math.min(3, (slot - 3) / 2)} className="fill-ink" />}
            </g>
          );
        })}
        {[0, Math.floor(days.length / 2), days.length - 1].map((i) => days[i] && (
          <text key={i} x={LEFT + i * slot + slot / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"} className="fill-muted font-mono" fontSize="10">{frDay(days[i].day)}</text>
        ))}
      </svg>
    </figure>
  );
}

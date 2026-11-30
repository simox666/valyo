// Vignettes des jeux : une illustration au trait par jeu, sur un aplat à la couleur de sa famille
// (orange pour la culture générale, bleu pour « Coup d'œil », orange plein pour le défi à la une).
// Dessins maison, sans photo ni image extérieure : ils suivent le thème clair ou sombre.

export type Family = "culture" | "oeil";
export type CoverId = keyof typeof COVERS;

const soft = { fill: "currentColor", fillOpacity: 0.16, stroke: "none" } as const;
const full = { fill: "currentColor", stroke: "none" } as const;

const COVERS = {
  // Sept cases, comme la grille de résultat du défi, sous un calendrier coché.
  defi: (
    <>
      <rect x="94" y="16" width="52" height="42" rx="6" /><path d="M94 29h52M107 11v9M133 11v9" /><path d="m109 43 7 7 14-15" strokeWidth="3" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={21 + i * 29} y="74" width="22" height="22" rx="4" {...([0, 1, 3, 4, 6].includes(i) ? full : {})} />)}
    </>
  ),
  // Un journal, et la question qu'on en tire.
  hebdo: (
    <>
      <rect x="42" y="18" width="112" height="84" rx="6" /><path d="M54 33h88" strokeWidth="4" />
      <rect x="54" y="45" width="36" height="28" rx="3" {...soft} /><rect x="54" y="45" width="36" height="28" rx="3" />
      <path d="M100 48h42M100 59h42M100 70h30M54 84h88M54 93h60" />
      <circle cx="184" cy="46" r="24" {...soft} /><circle cx="184" cy="46" r="24" />
      <path d="M176 40a8 8 0 1 1 11.5 7.2c-2.4 1.3-3.5 2.8-3.5 5.3" strokeWidth="3" /><circle cx="184" cy="60" r="2.2" {...full} />
    </>
  ),
  // Trois réponses, dont la bonne.
  quiz: (
    <>
      {[20, 49, 78].map((y, i) => (
        <g key={y}>
          {i === 1 && <rect x="62" y={y} width="150" height="22" rx="6" {...soft} />}
          <rect x="62" y={y} width="150" height="22" rx="6" />
          <circle cx="40" cy={y + 11} r="10" {...(i === 1 ? full : {})} />
          <path d={`M74 ${y + 11}h${[70, 104, 54][i]}`} />
        </g>
      ))}
      <path d="m35 60 4 4 7-8" stroke="rgb(var(--c-surface))" strokeWidth="2.6" />
    </>
  ),
  // Une règle graduée et trois objets posés dessus.
  echelle: (
    <>
      <path d="M20 82h200" strokeWidth="3" />
      {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${20 + i * 20} 82v${i % 5 === 0 ? 14 : 7}`} />)}
      <path d="M70 82V52M132 82V40M186 82V58" strokeDasharray="1 5" />
      <circle cx="70" cy="43" r="9" {...full} /><circle cx="132" cy="29" r="11" {...soft} /><circle cx="132" cy="29" r="11" /><circle cx="186" cy="50" r="8" {...full} fillOpacity={0.55} />
    </>
  ),
  // La courbe tracée à la main (pointillés) et la vraie (trait plein).
  courbe: (
    <>
      <path d="M30 18v80h188" />
      <path d="M30 86c40-2 72-10 104-30s52-32 80-36V98H30z" {...soft} />
      <path d="M30 86c40-2 72-10 104-30s52-32 80-36" strokeWidth="3" />
      <path d="M30 86c46 2 84-2 118-18s46-18 66-22" strokeDasharray="1 7" strokeWidth="3" />
      <circle cx="30" cy="86" r="4.5" {...full} /><circle cx="214" cy="46" r="6" fill="rgb(var(--c-surface))" />
    </>
  ),
  // Une frise et ses cartes, dont une encore en main.
  frise: (
    <>
      <path d="M16 60h204M212 53l8 7-8 7" />
      <circle cx="56" cy="60" r="4.5" {...full} /><circle cx="120" cy="60" r="4.5" {...full} /><circle cx="184" cy="60" r="4.5" fill="rgb(var(--c-surface))" />
      <path d="M56 55V46M120 65v9" />
      <rect x="32" y="16" width="48" height="30" rx="5" /><path d="M41 27h30M41 36h18" />
      <rect x="96" y="74" width="48" height="30" rx="5" /><path d="M105 85h30M105 94h18" />
      <g transform="rotate(-8 184 26)"><rect x="160" y="9" width="48" height="30" rx="5" {...soft} /><rect x="160" y="9" width="48" height="30" rx="5" /><path d="M169 20h30M169 29h18" /></g>
    </>
  ),
} as const;

const TONES = { culture: "bg-accent-soft text-accent", oeil: "bg-azur-soft text-azur", solid: "bg-accent text-white" } as const;

export function Cover({ id, tone, className = "" }: { id: CoverId; tone: keyof typeof TONES; className?: string }) {
  return (
    <span aria-hidden className={`flex items-center justify-center ${TONES[tone]} ${className}`}>
      <svg viewBox="0 0 240 120" className="h-full max-h-36 w-full" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        {COVERS[id]}
      </svg>
    </span>
  );
}

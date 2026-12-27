import type { AgentProvider } from '@platform/contracts';

/** One decimal, so that the server and every browser write the same path. */
const round = (value: number) => Math.round(value * 10) / 10;
const mix = (from: number, to: number, share: number) => round(from + (to - from) * share);

/** x and y of a curve's start, its two handles and its end. */
type Curve = readonly [number, number, number, number, number, number, number, number];

interface Art {
  /** Lines are drawn at even steps between each pair of curves, which gives the fabric look. */
  waves: readonly (readonly [Curve, Curve])[];
  /** Shape of the coil: how the ring that sweeps along it turns and grows. */
  coil: { turn: number; phase: number; squash: number };
  strong: string;
  soft: string;
}

const ART: Readonly<Record<AgentProvider, Art>> = {
  meta_muse: {
    waves: [
      [
        [0, 20, 130, 30, 150, 170, 410, -120],
        [0, 148, 150, 70, 210, 130, 410, 138],
      ],
    ],
    coil: { turn: 1, phase: 0.2, squash: 0.42 },
    strong: '#1c5fe0',
    soft: '#5aaef8',
  },
  anthropic_claude_duet: {
    waves: [
      [
        [0, 112, 220, 80, 250, 110, 410, -90],
        [0, 150, 130, 70, 300, 110, 410, 30],
      ],
    ],
    coil: { turn: 1.5, phase: 1.9, squash: 0.36 },
    strong: '#c04a1f',
    soft: '#ef9468',
  },
  openai_chatgpt_dots: {
    waves: [
      [
        [0, 150, 150, -10, 190, 40, 280, 150],
        [0, 14, 190, -10, 250, 130, 410, 128],
      ],
    ],
    coil: { turn: 1.25, phase: 3.4, squash: 0.4 },
    strong: '#0c7257',
    soft: '#57c79c',
  },
};

const LINES = 60;

/** The woven wave above a card. Decorative. */
export function WaveArt({ provider, className }: { provider: AgentProvider; className?: string }) {
  const { waves, strong } = ART[provider];
  return (
    <svg
      viewBox="0 0 410 148"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <g fill="none" stroke={strong} strokeWidth="0.9" strokeOpacity="0.75">
        {waves.map(([from, to], wave) =>
          Array.from({ length: LINES }, (_, line) => {
            const [x0, y0, x1, y1, x2, y2, x3, y3] = from.map((value, index) =>
              mix(value, to[index] ?? value, line / (LINES - 1)),
            );
            return (
              <path
                key={`${wave}-${line}`}
                d={`M${x0} ${y0}C${x1} ${y1} ${x2} ${y2} ${x3} ${y3}`}
              />
            );
          }),
        )}
      </g>
    </svg>
  );
}

const RINGS = 96;

/** A ring swept along a closed curve, like a drawing machine makes. Decorative. */
export function CoilArt({ provider, className }: { provider: AgentProvider; className?: string }) {
  const { coil, strong, soft } = ART[provider];
  return (
    <svg viewBox="0 0 360 290" aria-hidden="true" focusable="false" className={className}>
      <g fill="none" strokeWidth="1.1">
        {Array.from({ length: RINGS }, (_, ring) => {
          const angle = (ring / RINGS) * Math.PI * 2;
          const x = round(180 + 112 * Math.cos(angle));
          const y = round(145 + 58 * Math.sin(angle * 2 + coil.phase) * Math.cos(angle / 2));
          const rx = round(46 + 18 * Math.sin(angle + coil.phase));
          const ry = round(rx * (coil.squash + 0.3 * Math.abs(Math.cos(angle + coil.phase))));
          const tilt = round((ring / RINGS) * 360 * coil.turn);
          return (
            <ellipse
              key={ring}
              cx={x}
              cy={y}
              rx={rx}
              ry={ry}
              transform={`rotate(${tilt} ${x} ${y})`}
              stroke={ring < RINGS / 2 ? soft : strong}
              strokeOpacity={ring < RINGS / 2 ? 0.7 : 0.9}
            />
          );
        })}
      </g>
    </svg>
  );
}

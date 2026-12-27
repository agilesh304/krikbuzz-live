// Everything that is drawn: the ball and its seam, chips, icons, team badges
// and the umpire. Ported from design/lib.mjs.
import { stitchPath, straight } from '../lib/seam.js';

// ---- the ball and its seam ----

const TONES = {
  leather: { fill: '#B5121B', shade: '#8E0C14', stitch: '#FFFFFF' },
  offline: { fill: '#59617F', shade: '#434A66', stitch: '#FFFFFF' },
  ink: { fill: '#151A33', shade: '#070A1C', stitch: '#FFFFFF' },
  rope: { fill: '#FFC31F', shade: '#E09F00', stitch: '#151A33' },
  field: { fill: '#13704A', shade: '#0C5135', stitch: '#FFFFFF' },
};

const HERO_SEAM = stitchPath([[[700, 104], [236, 92], [36, 74], [36, 206]], straight(36, 206, 244)]);
const HERO_SEAM_OFF_BALL = stitchPath([straight(36, 244, 330)]);

/** The big ball behind the score. Its seam leaves the ball and becomes the feed. */
export function HeroBall({ tone = 'leather', broken = false }) {
  const { fill, shade, stitch } = TONES[tone];
  return (
    <svg className="art" width="100%" height="332" aria-hidden="true">
      <circle cx="240" cy="-4" r="336" fill={shade} />
      <circle cx="250" cy="-18" r="328" fill={fill} />
      <path d={HERO_SEAM} stroke={stitch} className="stitch" />
      {broken
        ? <path d="M36 250V332" className="gap" />
        : <path d={HERO_SEAM_OFF_BALL} className="stitch stitch-page" />}
    </svg>
  );
}

const MOMENT_SEAM = stitchPath([[[700, 104], [236, 92], [36, 74], [36, 206]], straight(36, 206, 566)]);

export function MomentBall({ tone }) {
  const { fill, shade, stitch } = TONES[tone];
  return (
    <svg className="art" width="100%" height="640" aria-hidden="true">
      <circle cx="240" cy="178" r="440" fill={shade} />
      <circle cx="250" cy="164" r="432" fill={fill} />
      <path d={MOMENT_SEAM} stroke={stitch} className="stitch" />
    </svg>
  );
}

const CARD_SEAM = stitchPath([[[236, 18], [72, 70], [24, 196], [88, 340]]]);

export function CardBall() {
  return (
    <svg className="art" width="390" height="392" viewBox="0 0 390 392" aria-hidden="true">
      <circle cx="195" cy="196" r="180" fill={TONES.leather.shade} />
      <circle cx="201" cy="188" r="170" fill={TONES.leather.fill} />
      <path d={CARD_SEAM} stroke="#fff" className="stitch" />
    </svg>
  );
}

const DESK_SEAM = stitchPath([[[58, 430], [44, 206], [66, 128], [400, 128]], [[400, 128], [450, 127], [500, 126], [552, 126]]]);

export function DeskBall({ tone = 'leather' }) {
  const { fill, shade, stitch } = TONES[tone];
  return (
    <svg className="art" width="600" height="540" aria-hidden="true">
      <circle cx="150" cy="96" r="424" fill={shade} />
      <circle cx="154" cy="80" r="414" fill={fill} />
      <path d={DESK_SEAM} stroke={stitch} className="stitch" />
    </svg>
  );
}

// On a desktop the seam leaves the ball sideways and turns down into the feed.
const DESK_JOIN = stitchPath([[[0, 46], [22, 46], [36, 60], [36, 106]]]);
export const DeskSeam = () => <svg className="join" width="60" height="106" aria-hidden="true"><path d={DESK_JOIN} className="stitch stitch-page" /></svg>;

const MINI_SEAM = stitchPath([[[0, 8], [600, 8], [1200, 8], [1800, 8]]]);
export const SeamLine = () => (
  <svg className="seam-line" width="100%" height="16" aria-hidden="true"><path d={MINI_SEAM} stroke="#fff" className="stitch" /></svg>
);

const AUTH_SEAM = stitchPath([[[700, -20], [330, 190], [180, 210], [70, 176]]]);
export const AuthBall = () => (
  <svg className="art" width="100%" height="300" aria-hidden="true">
    <circle cx="268" cy="-50" r="336" fill={TONES.leather.shade} />
    <circle cx="278" cy="-64" r="328" fill={TONES.leather.fill} />
    <path d={AUTH_SEAM} stroke="#fff" className="stitch" />
  </svg>
);

// ---- a chip for every ball ----

export function chipOf(ball) {
  if (ball.wicket) return ['w', 'W', 'wicket'];
  if (ball.extraType) return ['x', { wide: 'Wd', noball: 'Nb', legbye: 'Lb' }[ball.extraType], { wide: 'wide', noball: 'no-ball', legbye: 'leg bye' }[ball.extraType]];
  if (ball.batRuns === 0) return ['dot', '', 'no run'];
  return [{ 4: 'four', 6: 'six' }[ball.batRuns] ?? 'run', ball.batRuns, { 4: 'four', 6: 'six' }[ball.batRuns] ?? `${ball.batRuns} run${ball.batRuns > 1 ? 's' : ''}`];
}

export function Chip({ ball, className = '' }) {
  const [kind, label, name] = chipOf(ball);
  return (
    <span className={`chip ${kind} ${className}`} role="img" aria-label={name}>
      {kind === 'dot' ? <span className="pt" /> : <span aria-hidden="true">{label}</span>}
    </span>
  );
}
export const EmptyChip = ({ missed = false }) => <span className={`chip ${missed ? 'miss' : 'next'}`} aria-hidden="true" />;

// ---- icons, on a 24 px grid ----

const ICONS = {
  live: <><circle cx="12" cy="12" r="8.5" /><path d="M8 5.5Q12 12 8 18.5M16 5.5Q12 12 16 18.5" /></>,
  scorecard: <path d="M4 4.5H20V19.5H4ZM4 9.5H20M10 9.5V19.5" />,
  leaders: <path d="M4 20V13H9V20M9.5 20V6H14.5V20M15 20V10H20V20M3 20H21" />,
  chat: <path d="M4 5H20V16H11L6.5 20V16H4Z" />,
  ask: <><circle cx="11" cy="11" r="7.5" /><path d="M16.5 16.5L21 21M9 9.2Q9.2 7.3 11 7.3Q13 7.3 13 9.2Q13 10.6 11 11.5M11 14.2V14.4" /></>,
  back: <path d="M15 5L8 12L15 19" />,
  send: <path d="M5 12H19M13 6L19 12L13 18" />,
  mic: <path d="M9 6Q9 3 12 3Q15 3 15 6V11Q15 14 12 14Q9 14 9 11ZM5.5 11Q5.5 17.5 12 17.5Q18.5 17.5 18.5 11M12 17.5V21" />,
  bell: <path d="M6 16V11Q6 5 12 5Q18 5 18 11V16L20 18H4ZM10 21H14M12 5V3" />,
  check: <path d="M5 12.5L10 17.5L19 7" />,
  close: <path d="M6 6L18 18M18 6L6 18" />,
  offline: <path d="M3 9Q12 2 21 9M6.5 12.5Q12 8.5 17.5 12.5M10 16Q12 14.7 14 16M12 19.5V19.6M4 21L20 3" />,
  play: <path d="M8 5L19 12L8 19Z" />,
  pause: <path d="M8 5V19M16 5V19" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20Q5 14 12 14Q19 14 19.5 20" /></>,
  eye: <><path d="M2.5 12Q7 5.5 12 5.5Q17 5.5 21.5 12Q17 18.5 12 18.5Q7 18.5 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  up: <path d="M12 19V5M6 11L12 5L18 11" />,
};
export const Icon = ({ name, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

// ---- team badges ----

const BADGES = {
  KON: ['#0B6E82', <path key="b" d="M5 12Q8 8 11 12T17 12T23 12M5 18Q8 14 11 18T17 18T23 18" strokeWidth="2.4" />],
  DEC: ['#D4500C', <path key="b" d="M5.5 10L14 15L22.5 10L14 21.5Z" fill="#fff" stroke="none" />],
  ARA: ['#3B5BA5', <path key="b" d="M7 20L14 7L21 20" strokeWidth="3" />],
  MAL: ['#2F5D3A', <path key="b" d="M9 21V10Q9 6 13 6H18M9 13H19" strokeWidth="2.6" />],
};
export const Badge = ({ team, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="14" cy="14" r="14" fill={BADGES[team][0]} stroke="none" />{BADGES[team][1]}
  </svg>
);

// ---- the umpire, who speaks for the system ----

const SKIN = '#8C5A3B';
const Arm = ({ d, hand, coat = '#FFFFFF' }) => (
  <>
    <path d={d} stroke={coat} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={hand[0]} cy={hand[1]} r="7.5" fill={SKIN} />
  </>
);
const LeftDown = <Arm d="M50 72L42 104" hand={[41, 114]} />;
const SIGNALS = {
  six: <><Arm d="M50 70L34 24" hand={[31, 13]} /><Arm d="M90 70L106 24" hand={[109, 13]} /></>,
  out: <>{LeftDown}<Arm d="M90 71L110 56L108 30" hand={[108, 20]} /><path d="M108 18V5" stroke={SKIN} strokeWidth="6" strokeLinecap="round" /></>,
  four: <>{LeftDown}<Arm d="M90 72L124 66" hand={[134, 64]} /><path d="M104 48Q118 40 132 46M108 90Q120 96 132 88" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>,
  wide: <><Arm d="M50 72L16 70" hand={[6, 70]} /><Arm d="M90 72L124 70" hand={[134, 70]} /></>,
  noball: <>{LeftDown}<Arm d="M90 72L124 70" hand={[134, 70]} /></>,
  review: <><Arm d="M50 72L30 58L34 36" hand={[35, 27]} /><Arm d="M90 72L110 58L106 36" hand={[105, 27]} /><path d="M22 14H118" stroke="#151A33" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 9" /></>,
  dead: (
    <>
      <path d="M51 72L44 98L80 116" stroke="#C3CAD9" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" /><Arm d="M51 72L44 98L80 116" hand={[86, 119]} />
      <path d="M89 72L96 98L60 116" stroke="#C3CAD9" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" /><Arm d="M89 72L96 98L60 116" hand={[54, 119]} />
    </>
  ),
};
export function Umpire({ signal, height = 120, legs = '#151A33' }) {
  return (
    <svg className="umpire" width={(height * 140) / 160} height={height} viewBox={signal === 'review' ? '0 6 140 154' : '0 0 140 160'} fill="none" aria-hidden="true">
      <path d="M56 118H84L88 158H74L70 130L66 158H52Z" fill={legs} />
      <path d="M50 62Q70 54 90 62L94 126H46Z" fill="#fff" />
      <path d="M66 60L70 66L74 60L73 92L70 97L67 92Z" fill="#B5121B" />
      <circle cx="70" cy="44" r="13" fill={SKIN} />
      <path d="M48 38Q70 30 92 38Q92 42 88 42H52Q48 42 48 38Z" fill="#fff" />
      <path d="M57 37Q58 22 70 22Q82 22 83 37Z" fill="#fff" />
      <path d="M57 36Q70 31 83 36V33Q70 28 57 33Z" fill="#B5121B" />
      {SIGNALS[signal]}
    </svg>
  );
}

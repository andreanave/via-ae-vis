// Scala di Bristol (1-7) disegnata a colori, così atleta e coach guardano la stessa figura (Nave 10/12).
// Disegni nostri, stilizzati: dal marrone scuro e compatto (1-2) al chiaro e acquoso (6-7).
const TONES = {
  1: ["#6b3a1f", "#4f2a16"], 2: ["#74401f", "#552e17"], 3: ["#7d4622", "#5a3118"], 4: ["#8a4f26", "#653a1c"],
  5: ["#96592b", "#6f411f"], 6: ["#a8773c", "#80592b"], 7: ["#b8904d", "#8f6d37"],
};
const SHINE = { fill: "#fff", opacity: 0.22, stroke: "none" };

const lumps = list => list.map(([cx, cy, rx, ry, rot], i) => (
  <g key={i} transform={`rotate(${rot} ${cx} ${cy})`}>
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} />
    <ellipse cx={cx - rx * 0.35} cy={cy - ry * 0.4} rx={rx * 0.38} ry={ry * 0.26} {...SHINE} />
  </g>
));

const SHAPES = {
  1: lumps([[9, 20, 5.5, 4.6, -12], [21, 11, 5, 4.2, 14], [33, 21, 5.8, 4.6, 0], [45, 12, 4.8, 4.2, -20], [56, 21, 5.2, 4.6, 10]]),
  2: (
    <>
      {[[11, 16], [19, 15], [27, 17], [35, 15], [43, 17], [51, 16]].map(([cx, cy], i) => <ellipse key={i} cx={cx} cy={cy} rx="6.2" ry="7.6" />)}
      <path d="M15 10v12M23 9v12M31 10v12M39 9v12M47 10v12" fill="none" strokeWidth="1" opacity="0.55" />
      <ellipse cx="17" cy="11" rx="4" ry="1.4" {...SHINE} />
    </>
  ),
  3: (
    <>
      <path d="M5 17c0-6 6-9 13-9h28c8 0 13 3 13 8.5S54 25 46 25H17c-7 0-12-2.5-12-8z" />
      <path d="M13 12l3 3-2 3M25 10.5l2 4 3-1M38 12l-2 4 3 2M49 12.5l2 3-1 3M21 22l3-2 2 3M42 22l3-2" fill="none" stroke="#e2b98f" strokeWidth="0.9" opacity="0.8" />
      <ellipse cx="24" cy="10.6" rx="9" ry="1.5" {...SHINE} />
    </>
  ),
  4: (
    <>
      <path d="M4 18.5c0-5.5 7-7.5 16-6.5 10 1 19 3.5 30-2 4-2 8-4.5 10-5.5 1.2-.6 2 .5 1.2 1.6C56 15 46 23 32 24.5 18 26 4 24.5 4 18.5z" />
      <path d="M9 15.5c6-1.6 14-1 22 .4" fill="none" stroke="#fff" strokeWidth="1.4" opacity="0.25" />
    </>
  ),
  5: (
    <>
      <path d="M4 17c0-4 3-6.5 7-6 3-2 7-.5 7.5 3 1.5 3-.5 6.5-4.5 6.5-1.5 1.5-5 1.5-6.5 0C5 21 4 19.5 4 17z" />
      <path d="M22 11c1-3 5-4 8-2.5 3 0 5 2.5 4 5.5-.5 3-4 4.5-7 3.5-3 .5-6-1-5.8-3.8-.5-1 .3-2 .8-2.7z" />
      <path d="M37 21c0-3 3-5 6-4.5 2-2 6-1.5 7 1.5 2 1.5 1.5 5-1.5 5.5-2 1.5-5 1.5-7 .3-3 .2-4.5-1-4.5-2.8z" />
      <path d="M50 10.5c1-2.5 4.5-3 6.5-1.5 2.5.5 3.5 3 2 5-1 2.5-4.5 3-6.5 1.5-2-.5-2.8-3-2-5z" />
      <ellipse cx="9.5" cy="13" rx="2.6" ry="1.2" {...SHINE} />
      <ellipse cx="27" cy="10" rx="2.6" ry="1.1" {...SHINE} />
      <ellipse cx="42" cy="18.4" rx="2.4" ry="1.1" {...SHINE} />
      <ellipse cx="54" cy="9.6" rx="2" ry="1" {...SHINE} />
    </>
  ),
  6: (
    <>
      <path d="M4 24.5c1.5-5 5.5-7 9.5-6 2-4.5 7-6 11-3.5 3-4.5 9.5-4.5 12.5-.5 4-3 9.5-2 11 2.5 4.5-1 9.5 1.5 11 5.5.8 2-.3 3.5-3 3.5H7c-2.6 0-3.6-1-3-1.5z" />
      <path d="M14 22c1-1.4 3-1.4 3.6.4M28 18c1-1.4 3-1.2 3.4.5M43 21c1-1.4 3-1.2 3.4.4M53 24c.8-1 2.4-1 2.8.4" fill="none" strokeWidth="0.9" opacity="0.7" />
      <ellipse cx="26" cy="15.6" rx="5" ry="1.2" {...SHINE} />
    </>
  ),
  7: (
    <>
      <path d="M5 21.5c0-3.5 8-5 16-4.5 7 .4 13-1.6 21-1.2 9 .4 16 1.6 16 4.4 0 2.6-6 3.4-12 3.8-7 .5-11 2-19 1.6C17 25.3 5 25 5 21.5z" />
      <ellipse cx="13" cy="28" rx="3.2" ry="1.4" />
      <ellipse cx="31" cy="28.8" rx="2.2" ry="1" />
      <ellipse cx="49" cy="27.8" rx="2.8" ry="1.2" />
      <circle cx="61" cy="17" r="1.1" />
      <ellipse cx="24" cy="18.6" rx="8" ry="1.2" {...SHINE} />
    </>
  ),
};

export default function BristolIcon({ type, size = 56 }) {
  const [fill, edge] = TONES[type] || TONES[4];
  return (
    <svg className="bristol-icon" viewBox="0 0 64 32" width={size} height={(size * 32) / 64} fill={fill} stroke={edge} strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SHAPES[type]}
    </svg>
  );
}

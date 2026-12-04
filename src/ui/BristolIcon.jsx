// Disegni semplici della scala di Bristol (1-7), a tratto, per la guida dell'atleta.
const SHAPES = {
  1: <><circle cx="12" cy="16" r="5" /><circle cx="26" cy="12" r="4.5" /><circle cx="39" cy="17" r="5" /><circle cx="52" cy="13" r="4" /></>,
  2: <path d="M8 16c0-5 4-7 8-6 2-3 7-3 9 0 2-3 7-3 9 0 2-3 7-3 9 0 4-1 8 2 8 6s-4 7-8 6c-2 3-7 3-9 0-2 3-7 3-9 0-2 3-7 3-9 0-4 1-8-1-8-6z" />,
  3: <><path d="M6 16c0-5 4-8 9-8h34c5 0 9 3 9 8s-4 8-9 8H15c-5 0-9-3-9-8z" /><path d="M18 9l2 4M30 9l-1 5M41 9l2 4M24 23l1-4M36 23l-2-4" /></>,
  4: <path d="M4 18c6-10 16-10 24-4s18 6 24-2c3-4 8-2 8 2s-6 12-18 10-16-8-24-6-8 6-12 4-3-2-2-4z" />,
  5: <><path d="M6 15c0-4 3-6 7-6s7 2 7 6-3 6-7 6-7-2-7-6z" /><path d="M24 13c0-3 3-5 6-5s6 2 6 5-3 6-6 6-6-3-6-6z" /><path d="M40 17c0-4 3-6 7-6s7 2 7 6-3 5-7 5-7-1-7-5z" /></>,
  6: <path d="M6 17l3-5 3 3 3-6 4 4 3-5 4 5 4-4 3 5 4-3 3 5 4-2 2 5-4 3-3-2-4 3-3-3-4 3-3-3-4 3-3-3-4 2-3-3-3 1z" />,
  7: <path d="M4 18c4-4 8 4 12 0s8 4 12 0 8 4 12 0 8 4 12 0 6 2 8 0M10 23c4-2 8 2 12 0s8 2 12 0 8 2 12 0" />,
};

export default function BristolIcon({ type, size = 56 }) {
  return (
    <svg viewBox="0 0 64 30" width={size} height={(size * 30) / 64} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SHAPES[type]}
    </svg>
  );
}

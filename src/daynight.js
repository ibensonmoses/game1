// Day/night cycle: pure time-of-day logic, clock formatting and sky palette.

export const DAY_CYCLE_SECONDS = 1200; // full 24-hour cycle = 20 minutes (10 min day + 10 min night)
export const MORNING_TIME = 0.02; // time skipped to after sleeping

// Wraps any time into [0, 1).
export function wrapTime(t) {
  return ((t % 1) + 1) % 1;
}

// Night runs from sunset (t = 0.5, 18:00) to sunrise (t = 1.0 / 0.0, 06:00).
export function isNight(t) {
  const w = wrapTime(t);
  return w >= 0.5 && w < 1;
}

function lerp(a, b, k) {
  return a + (b - a) * k;
}

function hexLerp(a, b, k) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (Math.round(lerp(ar, br, k)) << 16) | (Math.round(lerp(ag, bg, k)) << 8) | Math.round(lerp(ab, bb, k));
}

// Clock time in HH:MM: sunrise 06:00, noon 12:00, sunset 18:00, midnight 00:00.
export function clockString(t) {
  const w = wrapTime(t);
  const totalMinutes = Math.floor((((w * 24 + 6) % 24) * 60) % (24 * 60));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

const LIGHT_STOPS = [
  [0, 0.55],
  [0.05, 1],
  [0.47, 1],
  [0.55, 0.26],
  [0.92, 0.26],
  [0.98, 0.6],
  [1, 0.55],
];

// Brightness multiplier: 1 at midday, ~0.26 at midnight, smooth dawn/dusk ramps.
export function lightLevel(t) {
  const w = wrapTime(t);
  for (let i = 0; i < LIGHT_STOPS.length - 1; i++) {
    const a = LIGHT_STOPS[i];
    const b = LIGHT_STOPS[i + 1];
    if (w >= a[0] && w <= b[0]) return lerp(a[1], b[1], (w - a[0]) / (b[0] - a[0]));
  }
  return LIGHT_STOPS[LIGHT_STOPS.length - 1][1];
}

const SKY_STOPS = [
  { t: 0.0, bg: 0xe9a36c, tint: 0xcbb4a7 }, // sunrise
  { t: 0.06, bg: 0x86c5f0, tint: 0xffffff }, // day
  { t: 0.46, bg: 0x86c5f0, tint: 0xffffff },
  { t: 0.52, bg: 0xe27b45, tint: 0xc9a28f }, // sunset
  { t: 0.6, bg: 0x0a0f24, tint: 0x7681ad }, // night
  { t: 0.9, bg: 0x0a0f24, tint: 0x7681ad },
  { t: 0.98, bg: 0xd89a8a, tint: 0xb9aab6 }, // pre-dawn
  { t: 1.0, bg: 0xe9a36c, tint: 0xcbb4a7 },
];

// Sky/fog colour, block tint and star visibility for a given time of day.
export function skyPalette(t) {
  const w = wrapTime(t);
  let a = SKY_STOPS[0];
  let b = SKY_STOPS[SKY_STOPS.length - 1];
  for (let i = 0; i < SKY_STOPS.length - 1; i++) {
    if (w >= SKY_STOPS[i].t && w <= SKY_STOPS[i + 1].t) {
      a = SKY_STOPS[i];
      b = SKY_STOPS[i + 1];
      break;
    }
  }
  const k = (w - a.t) / (b.t - a.t);
  const light = lightLevel(t);
  const stars = Math.max(0, Math.min(1, (0.78 - light) / 0.44));
  return {
    background: hexLerp(a.bg, b.bg, k),
    fog: hexLerp(a.bg, b.bg, k),
    tint: hexLerp(a.tint, b.tint, k),
    stars,
  };
}

// What happens when the player tries to sleep in a bed.
export function sleepOutcome({ time, dimension }) {
  if (dimension !== 'overworld') return { ok: false, message: 'Beds only work in the Overworld.' };
  if (!isNight(time)) return { ok: false, message: 'You can only sleep at night.' };
  return { ok: true, message: 'You slept until morning.', morningTime: MORNING_TIME };
}

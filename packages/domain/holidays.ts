// South African public holidays, for the 5-day clock in sla.ts.
//
// Dates are ISO strings ('2026-08-10'), never Date objects, so no timezone can
// shift a holiday onto the wrong day. Computed rather than listed, so the
// calendar never runs out; once-off declared days go in ZA_ADDITIONAL_HOLIDAYS.

export type IsoDate = string // 'YYYY-MM-DD'

const FIXED: ReadonlyArray<readonly [month: number, day: number, name: string]> = [
  [1, 1, "New Year's Day"],
  [3, 21, 'Human Rights Day'],
  [4, 27, 'Freedom Day'],
  [5, 1, "Workers' Day"],
  [6, 16, 'Youth Day'],
  [8, 9, "National Women's Day"],
  [9, 24, 'Heritage Day'],
  [12, 16, 'Day of Reconciliation'],
  [12, 25, 'Christmas Day'],
  [12, 26, 'Day of Goodwill'],
]

/**
 * Once-off holidays declared by the government (e.g. election days). Add as a
 * code change with the Government Gazette reference. Not subject to the
 * Sunday rule.
 */
export const ZA_ADDITIONAL_HOLIDAYS: ReadonlyArray<{ date: IsoDate; name: string; source: string }> = [
  // TODO: check whether the 2026 local government election day was gazetted, and add it here.
]

const iso = (y: number, m: number, d: number): IsoDate =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`)

export function addDaysIso(date: IsoDate, n: number): IsoDate {
  const d = utc(date)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** 0 = Sunday … 6 = Saturday. */
export const dayOfWeek = (date: IsoDate): number => utc(date).getUTCDay()

/** Anonymous Gregorian algorithm. */
function easterSunday(y: number): IsoDate {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return iso(y, month, day)
}

const cache = new Map<number, Map<IsoDate, string>>()

export function publicHolidaysFor(year: number): Map<IsoDate, string> {
  const hit = cache.get(year)
  if (hit) return hit
  const out = new Map<IsoDate, string>()
  for (const [m, d, name] of FIXED) {
    const date = iso(year, m, d)
    out.set(date, name)
    // Public Holidays Act s2(1): a holiday on a Sunday makes the following
    // Monday a holiday. No cascade: Christmas on a Sunday makes Monday the
    // 26th "observed", which is Goodwill anyway, and no Tuesday is added.
    if (dayOfWeek(date) === 0) {
      const monday = addDaysIso(date, 1)
      if (!out.has(monday)) out.set(monday, `${name} (observed)`)
    }
  }
  const easter = easterSunday(year)
  out.set(addDaysIso(easter, -2), 'Good Friday')
  out.set(addDaysIso(easter, 1), 'Family Day')
  for (const h of ZA_ADDITIONAL_HOLIDAYS) if (h.date.startsWith(`${year}-`)) out.set(h.date, h.name)
  cache.set(year, out)
  return out
}

export function isPublicHoliday(date: IsoDate): boolean {
  return publicHolidaysFor(Number(date.slice(0, 4))).has(date)
}

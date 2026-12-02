import { InputError } from "./errors.mjs";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad(value, width) {
  return String(value).padStart(width, "0");
}

function compact({ year, month, day }) {
  return `${pad(year, 4)}${pad(month, 2)}${pad(day, 2)}`;
}

function parts(ymd) {
  return { year: Number(ymd.slice(0, 4)), month: Number(ymd.slice(4, 6)), day: Number(ymd.slice(6, 8)) };
}

export function isRealDate(ymd) {
  const { year, month, day } = parts(ymd);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Glosign dates are Korean local dates, so "today" is computed in Asia/Seoul. */
export function todaySeoul(now = new Date()) {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  return compact({ year: kst.getUTCFullYear(), month: kst.getUTCMonth() + 1, day: kst.getUTCDate() });
}

export function yearBefore(ymd) {
  const { year, month, day } = parts(ymd);
  const lastDay = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
  return compact({ year: year - 1, month, day: Math.min(day, lastDay) });
}

/** Accepts YYYYMMDD or YYYY-MM-DD and returns YYYYMMDD, the only format the API takes. */
export function normalizeYmd(value, label) {
  if (typeof value !== "string") {
    throw new InputError(`${label}은 YYYYMMDD 또는 YYYY-MM-DD 문자열이어야 합니다.`);
  }
  const text = value.trim();
  const match = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(text);
  if (!match || (text.includes("-") && !/^\d{4}-\d{2}-\d{2}$/.test(text))) {
    throw new InputError(`${label}은 YYYYMMDD 또는 YYYY-MM-DD 형식이어야 합니다.`);
  }
  const ymd = `${match[1]}${match[2]}${match[3]}`;
  if (!isRealDate(ymd)) {
    throw new InputError(`${label}이 달력에 없는 날짜입니다.`);
  }
  return ymd;
}

/**
 * The API requires both from and to (400 "from date not found" otherwise).
 * Defaults: to = today (KST), from = one year before `to`.
 */
export function resolveRange(dateFrom, dateTo, now = new Date()) {
  const to = dateTo === undefined || dateTo === null || dateTo === "" ? todaySeoul(now) : normalizeYmd(dateTo, "dateTo");
  const from = dateFrom === undefined || dateFrom === null || dateFrom === "" ? yearBefore(to) : normalizeYmd(dateFrom, "dateFrom");
  if (from > to) {
    throw new InputError("dateFrom이 dateTo보다 늦습니다.");
  }
  return { from, to, defaulted: { from: dateFrom === undefined || dateFrom === null || dateFrom === "", to: dateTo === undefined || dateTo === null || dateTo === "" } };
}

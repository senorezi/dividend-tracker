// How money, shares and dates are written on the site.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MINUS = "−";

/** "$1,234.50", "−$35.10": dollars with cents, always. */
export function formatMoney(value: number): string {
  const cents = Math.round(value * 100) / 100;
  const text = Math.abs(cents).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return cents < 0 ? `${MINUS}${text}` : text;
}

/** "+$120.40", "−$35.10", "$0.00": a gain or loss. */
export function formatSignedMoney(value: number): string {
  const cents = Math.round(value * 100) / 100;
  return cents > 0 ? `+${formatMoney(cents)}` : formatMoney(cents === 0 ? 0 : cents);
}

/** "+8.1%", "−2.0%", "0.0%": a change, one decimal. */
export function formatSignedPercent(value: number): string {
  const tenths = Math.round(value * 10) / 10;
  const text = Math.abs(tenths).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return tenths > 0 ? `+${text}%` : tenths < 0 ? `${MINUS}${text}%` : `${text}%`;
}

/** "$0.2745", "$0.53": a dividend per share, 2 to 4 decimals. */
export function formatPerShare(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** "120", "1,500", "12.5": shares as typed, up to 6 decimals. */
export function formatShares(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/** "$156", "$12,346": the nearest dollar, for a bar. */
export function formatWholeMoney(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

/** "January 2027", from "2027-01". */
export function formatMonth(month: string): string {
  return `${LONG_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** "Jan", from "2027-01". */
export function shortMonth(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1];
}

/** "Nov 30", with the year only when it isn't `year`: "Dec 29, 2025" when `year` is 2026. */
export function formatDayIn(day: string, year: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${day.slice(0, 4) !== year ? `, ${y}` : ""}`;
}

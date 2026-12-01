// Investor note math (client-safe). Rates are annual percentages (12 = 12%), simple interest.

const round = (v) => Math.round(v * 100) / 100;

function addMonths(dateString, months) {
  const [y, m, d] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, last));
  return date.toISOString().slice(0, 10);
}

export function noteSummary(note, payments = [], { today = new Date().toISOString().slice(0, 10), year = Number(today.slice(0, 4)) } = {}) {
  const paid = payments.filter((p) => p.status !== "Scheduled").sort((a, b) => a.payment_date.localeCompare(b.payment_date));
  const principalPaid = round(paid.reduce((s, p) => s + Number(p.principal || 0), 0));
  const interestPaid = round(paid.reduce((s, p) => s + Number(p.interest || 0), 0));
  const inYear = paid.filter((p) => p.payment_date.startsWith(String(year)));
  const outstanding = ["Paid Off", "Cancelled"].includes(note.status) ? 0 : round(Math.max(0, Number(note.principal) - principalPaid));
  const monthlyInterest = round((outstanding * Number(note.rate)) / 100 / 12);
  const step = note.payment_frequency === "Quarterly" ? 3 : note.payment_frequency === "Monthly" ? 1 : null;

  let nextPayment = null;
  if (outstanding > 0) {
    if (step) {
      const anchor = paid.length ? paid[paid.length - 1].payment_date : note.start_date;
      nextPayment = addMonths(anchor, step);
      if (note.maturity_date && nextPayment > note.maturity_date) nextPayment = note.maturity_date;
    } else nextPayment = note.maturity_date || null;
  }
  const scheduled = payments.filter((p) => p.status === "Scheduled").sort((a, b) => a.payment_date.localeCompare(b.payment_date))[0];
  if (scheduled) nextPayment = scheduled.payment_date;

  const nextAmount = outstanding > 0 ? (scheduled ? round(Number(scheduled.interest || 0) + Number(scheduled.principal || 0)) : step ? round(monthlyInterest * step) : null) : null;
  const daysToMaturity = note.maturity_date ? Math.round((Date.parse(`${note.maturity_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) : null;

  return {
    principalPaid,
    interestPaid,
    outstanding,
    monthlyInterest,
    nextPayment,
    nextAmount,
    daysToMaturity,
    interestPaidYear: round(inYear.reduce((s, p) => s + Number(p.interest || 0), 0)),
    principalPaidYear: round(inYear.reduce((s, p) => s + Number(p.principal || 0), 0)),
  };
}

export function portfolioSummary(notes, paymentsByNote, opts) {
  const rows = notes.map((n) => ({ note: n, ...noteSummary(n, paymentsByNote[n.id] || [], opts) }));
  const active = rows.filter((r) => r.outstanding > 0);
  const outstanding = round(active.reduce((s, r) => s + r.outstanding, 0));
  const weightedRate = outstanding ? round(active.reduce((s, r) => s + r.outstanding * Number(r.note.rate), 0) / outstanding) : 0;
  return {
    rows,
    outstanding,
    weightedRate,
    activeCount: active.length,
    interestPaid: round(rows.reduce((s, r) => s + r.interestPaid, 0)),
    interestPaidYear: round(rows.reduce((s, r) => s + r.interestPaidYear, 0)),
    monthlyIncome: round(active.reduce((s, r) => s + r.monthlyInterest, 0)),
  };
}

export const usd = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const NOTE_STATUSES = ["Active", "Extended", "Paid Off", "Default", "Cancelled"];
export const FREQUENCIES = ["Monthly", "Quarterly", "At Maturity"];

// Preliminary terms sent to the borrower in the qualification (fee request) email.
//
// Each program's pricing lives in TERM_SHEETS. A program sends terms only when its rate is set
// (rateLow). Leave a value null to leave that line out. Rates are annual decimals (0.0599 = 5.99%).
// Leverage limits come from UW_GUIDELINES so the terms always match the screen.

import { UW_GUIDELINES, monthlyPayment, num } from "./underwriting";
import { PROCESSING_FEES } from "./fees";

export const TERM_SHEETS = {
  dscr: {
    rateLow: 0.0599,
    rateHigh: 0.09,
    termLabel: "30-year term, 30-year amortization",
    originationPct: null, // e.g. 0.02 = 2 points
    originationMin: null,
    prepay: null, // e.g. "3-2-1 step-down"
  },
  "fix-and-flip": { rateLow: 0.08, rateHigh: 0.12, rateNote: "based on risk", termLabel: null, originationPct: 0.01, originationMin: null, interestOnly: true },
  bridge: { rateLow: 0.08, rateHigh: 0.12, rateNote: "based on risk", termLabel: null, originationPct: 0.01, originationMin: null, interestOnly: true },
  gap: { rateLow: 0.14, rateHigh: 0.18, rateNote: "based on risk", termLabel: null, originationPct: 0.005, originationMin: 1500, interestOnly: true },
  // Flat funding fees, no origination. Structure reviewed by NVC's attorney (per Mike, Dec 2026).
  transactional: { feeLow: 0.02, feeHigh: 0.02, termLabel: "24 hours", feeBasis: "of the funded amount per 24 hours" },
  emd: { feeLow: 0.25, feeHigh: 0.5, termLabel: "30-60 days", feeBasis: "of the EMD amount, based on risk, deal strength and likelihood of closing" },
};

const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
const pct = (v, d = 2) => `${Number((v * 100).toFixed(d))}%`;
const rate = (v) => `${(v * 100).toFixed(2)}%`;

export function termsConfigured(product) {
  return Boolean(TERM_SHEETS[product]?.rateLow || TERM_SHEETS[product]?.feeLow);
}

function rateRange(t) {
  return t.rateHigh && t.rateHigh !== t.rateLow ? `${rate(t.rateLow)} – ${rate(t.rateHigh)}` : rate(t.rateLow);
}

function origination(t, loan) {
  if (!t.originationPct && !t.originationMin) return null;
  const amount = Math.max(t.originationPct ? loan * t.originationPct : 0, t.originationMin || 0);
  const basis = t.originationPct ? `${pct(t.originationPct)} of the loan${t.originationMin ? `, ${money(t.originationMin)} minimum` : ""}` : `${money(t.originationMin)} flat`;
  return `${basis} (est. ${money(amount)})`;
}

// Returns { rows: [[label, value]], note } or null when the program has no terms set.
export function preliminaryTerms(deal) {
  const t = TERM_SHEETS[deal.product];
  if (!termsConfigured(deal.product)) return null;
  const f = deal.form_data || {};
  const g = UW_GUIDELINES;
  const loan = (deal.product === "emd" ? num(f.emdAmount) : null) || num(deal.loan_amount) || num(f.loanAmount);
  if (!loan) return null;

  // Flat-fee programs (transactional, EMD): fee as a share of the funded amount, no origination.
  if (t.feeLow) {
    const feeRange = t.feeHigh && t.feeHigh !== t.feeLow ? `${pct(t.feeLow, 0)} – ${pct(t.feeHigh, 0)}` : pct(t.feeLow, 0);
    const est = t.feeHigh && t.feeHigh !== t.feeLow ? `${money(loan * t.feeLow)} – ${money(loan * t.feeHigh)}` : money(loan * t.feeLow);
    const rows = [
      [deal.product === "emd" ? "EMD amount requested" : "Funding amount requested", money(loan)],
      ["Term", t.termLabel],
      ["Funding fee", `${feeRange} ${t.feeBasis}`],
      ["Est. funding fee", est],
      ["Origination", "None"],
      ...(PROCESSING_FEES[deal.product] ? [["Processing fee", `$${PROCESSING_FEES[deal.product]}, invoiced by New Vine Capital and paid before closing`]] : []),
    ];
    return {
      rows,
      note: "These are preliminary terms based on the information you submitted. Final terms are set after review of the contract, title and closing details. This is not a commitment to fund.",
    };
  }
  const price = num(deal.purchase_price) || num(f.purchasePrice);
  const asIs = num(deal.as_is_value) || num(f.asIsValue);
  const rows = [["Loan amount requested", money(loan)]];
  const transaction = f.transactionType || "purchase";

  if (deal.product === "dscr") {
    const c = g.dscr;
    const maxLtv = transaction === "cash-out" ? c.maxLtvCashOut : transaction === "refinance" ? c.maxLtvRateTerm : c.maxLtvPurchase;
    const basis = transaction === "purchase" ? [price, asIs].filter(Boolean).reduce((a, b) => Math.min(a, b), Infinity) : asIs;
    const txLabel = { purchase: "purchase", refinance: "rate/term refinance", "cash-out": "cash-out refinance" }[transaction] || transaction;
    rows.push(["Maximum leverage", `Up to ${pct(maxLtv, 0)} LTV (${txLabel})${Number.isFinite(basis) && basis ? `, about ${money(basis * maxLtv)}` : ""}`]);
    if (Number.isFinite(basis) && basis) rows.push(["Your requested LTV", pct(loan / basis, 1)]);
    rows.push(["Interest rate", `${rateRange(t)}, based on credit, LTV, DSCR and property`]);
    if (t.termLabel) rows.push(["Term", t.termLabel]);
    const pi = (r) => monthlyPayment(loan, r, c.amortYears);
    rows.push(["Est. principal & interest", t.rateHigh ? `${money(pi(t.rateLow))} – ${money(pi(t.rateHigh))} per month` : `${money(pi(t.rateLow))} per month`]);
    const taxes = num(f.annualTaxes);
    const insurance = num(f.annualInsurance);
    const hoa = num(f.monthlyHoa) || 0;
    const rent = num(f.monthlyRent);
    if (taxes !== null && insurance !== null) {
      const escrow = taxes / 12 + insurance / 12 + hoa;
      const lo = pi(t.rateLow) + escrow;
      const hi = pi(t.rateHigh || t.rateLow) + escrow;
      rows.push(["Est. total payment (PITIA)", lo === hi ? `${money(lo)} per month` : `${money(lo)} – ${money(hi)} per month`]);
      if (rent) rows.push(["Est. DSCR", lo === hi ? (rent / lo).toFixed(2) : `${(rent / hi).toFixed(2)} – ${(rent / lo).toFixed(2)} (minimum ${c.minDscr.toFixed(2)})`]);
    }
    if (t.prepay) rows.push(["Prepayment", t.prepay]);
  } else {
    // Short-term programs: interest-only payment estimate on the requested amount.
    rows.push(["Interest rate", `${rateRange(t)}${t.rateNote ? `, ${t.rateNote}` : ""}, interest only`]);
    if (t.termLabel) rows.push(["Term", t.termLabel]);
    if (t.interestOnly) {
      const io = (r) => (loan * r) / 12;
      rows.push(["Est. interest-only payment", t.rateHigh ? `${money(io(t.rateLow))} – ${money(io(t.rateHigh))} per month` : `${money(io(t.rateLow))} per month`]);
    }
    if (deal.product === "fix-and-flip") rows.push(["Maximum leverage", `Up to ${pct(g.fixAndFlip.maxLtc, 0)} of purchase + rehab, capped at ${pct(g.fixAndFlip.maxArvLtv, 0)} of ARV`]);
    if (deal.product === "bridge") rows.push(["Maximum leverage", `Up to ${pct(g.bridge.maxLtvWarn, 0)} LTV`]);
    if (deal.product === "gap") rows.push(["Maximum leverage", `Combined with the senior loan, up to ${pct(g.gap.maxCltvWarn, 0)} of value`]);
    if (t.flatFee) rows.push(["Fee", money(t.flatFee)]);
  }

  const orig = origination(t, loan);
  if (orig) rows.push(["Origination", orig]);
  return {
    rows,
    note: "These are preliminary terms based on the information you submitted. Final rate, leverage and fees are set after underwriting, valuation, credit and title review. This is not a commitment to lend.",
  };
}

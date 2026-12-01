// Lending partner criteria matching and the anonymized deal summary (client-safe).

import { CREDIT_BANDS, PRODUCTS, RETIRED_PRODUCTS, num } from "./underwriting";

export const PARTNER_PRODUCTS = PRODUCTS.filter((p) => p.group === "Real Estate" && !RETIRED_PRODUCTS.includes(p.value));
export const PROPERTY_TYPES = [
  { value: "sfr", label: "Single family" },
  { value: "2-4", label: "2-4 units" },
  { value: "multifamily", label: "Multifamily 5+" },
  { value: "condo", label: "Condo / townhome" },
  { value: "mixed-use", label: "Mixed use" },
  { value: "commercial", label: "Commercial" },
  { value: "land", label: "Land" },
];
export const MATCH_STATUSES = ["Sent", "Interested", "Passed", "Package Sent", "Funded", "Email Failed"];

const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const label = (list, value) => list.find((i) => i.value === value)?.label || value;

function dealLtv(deal) {
  const loan = num(deal.loan_amount);
  const basis = [num(deal.purchase_price), num(deal.as_is_value)].filter((v) => v && v > 0);
  if (!loan || !basis.length) return null;
  return loan / Math.min(...basis);
}

function dealDscr(deal) {
  const metric = (deal.screen_result?.metrics || []).find((m) => m.label === "Est. DSCR");
  if (!metric) return null;
  const values = String(metric.value).split(/[–-]/).map(Number).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null; // best-case estimate; the partner prices its own rate
}

// Returns { match, reasons } where reasons explains each miss (or notes for unknowns).
export function matchPartner(partner, deal) {
  const misses = [];
  const notes = [];
  if (!partner.products?.includes(deal.product)) misses.push(`does not lend on ${label(PRODUCTS, deal.product)}`);
  const state = String(deal.property_state || "").trim().toUpperCase();
  if (partner.states?.length) {
    if (!state) notes.push("property state not provided");
    else if (!partner.states.map((s) => s.toUpperCase()).includes(state)) misses.push(`not lending in ${state}`);
  }
  if (partner.property_types?.length && deal.property_type && !partner.property_types.includes(deal.property_type)) {
    misses.push(`no ${label(PROPERTY_TYPES, deal.property_type)}`);
  }
  const loan = num(deal.loan_amount);
  if (loan) {
    if (partner.min_loan && loan < Number(partner.min_loan)) misses.push(`loan under ${money(partner.min_loan)} minimum`);
    if (partner.max_loan && loan > Number(partner.max_loan)) misses.push(`loan over ${money(partner.max_loan)} maximum`);
  } else if (partner.min_loan || partner.max_loan) notes.push("loan amount not provided");
  if (partner.max_ltv) {
    const ltv = dealLtv(deal);
    if (ltv === null) notes.push("LTV unknown");
    else if (ltv > Number(partner.max_ltv)) misses.push(`LTV ${pct(ltv)} over ${pct(partner.max_ltv)}`);
  }
  if (partner.min_credit) {
    const band = CREDIT_BANDS.find((b) => b.value === deal.form_data?.creditBand);
    if (!band || band.floor === null) notes.push("credit unknown");
    else if (band.floor < Number(partner.min_credit)) misses.push(`credit ${band.label} under ${partner.min_credit}`);
  }
  if (partner.min_dscr && deal.product === "dscr") {
    const dscr = dealDscr(deal);
    if (dscr === null) notes.push("DSCR unknown");
    else if (dscr < Number(partner.min_dscr)) misses.push(`DSCR ${dscr.toFixed(2)} under ${partner.min_dscr}`);
  }
  return { match: misses.length === 0, reasons: misses.length ? misses : notes };
}

// Anonymized deal summary: what a partner sees before saying they are interested.
export function dealSummaryRows(deal) {
  const f = deal.form_data || {};
  const rows = [
    ["Program", deal.screen_result?.productLabel || label(PRODUCTS, deal.product)],
    ["Transaction", f.transactionType],
    ["Location", [deal.property_city, deal.property_state, deal.property_zip].filter(Boolean).join(", ")],
    ["Property type", deal.property_type ? label(PROPERTY_TYPES, deal.property_type) : null],
    ["Occupancy", f.occupancy],
    ["Loan amount", num(deal.loan_amount) ? money(num(deal.loan_amount)) : null],
    ["Purchase price", num(deal.purchase_price) ? money(num(deal.purchase_price)) : null],
    ["As-is value", num(deal.as_is_value) ? money(num(deal.as_is_value)) : null],
    ["Rehab budget", num(f.rehabBudget) ? money(num(f.rehabBudget)) : null],
    ["ARV", num(f.arv) ? money(num(f.arv)) : null],
    ["Senior loan", num(f.seniorLoanAmount) ? money(num(f.seniorLoanAmount)) : null],
    ["Monthly rent", num(f.monthlyRent) ? money(num(f.monthlyRent)) : null],
    ["Credit range", f.creditBand ? label(CREDIT_BANDS, f.creditBand) : null],
    ["Experience (deals, 3 yrs)", f.experienceDeals],
    ["Target closing", deal.closing_date],
    ["Exit strategy", f.exitStrategy],
  ];
  for (const m of deal.screen_result?.metrics || []) {
    if (["LTV", "LTC", "ARV LTV", "Est. DSCR", "Total financed / cost", "Spread", "EMD / price"].includes(m.label)) rows.push([m.label, m.value]);
  }
  return rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
}


// Underwriting fee rules (client-safe).
//
// DSCR with 12 months of verifiable rental income: Valuation Report ($250, paid to True Point
//   Valuations) + Credit Report ($25, paid to NVC).
// DSCR without it: full 1004 + 1007 appraisal ordered through Appraisal Links (borrower pays
//   Appraisal Links directly) + Credit Report ($25).
// All other real estate deals: Valuation Report ($250) + Credit Report ($25).
// NVC does not process card payments on the website; each fee is paid to its provider and
// marked paid in the Deal Pipeline.

import { BUSINESS_PRODUCTS } from "./underwriting";

export const FEE_ITEMS = {
  valuationReport: { label: "Valuation Report", amount: 250, payee: "True Point Valuations", affiliated: true, linkEnv: null }, // invoiced by True Point through Stripe
  appraisal: { label: "Full Appraisal (1004 + 1007)", amount: null, payee: "Appraisal Links", affiliated: false, linkEnv: null },
  creditReport: { label: "Credit Report", amount: 25, payee: "New Vine Capital", affiliated: false, linkEnv: "CREDIT_REPORT_PAYMENT_URL" },
};

export const VALUATION_TYPES = {
  "valuation-report": "Valuation Report ($250, True Point Valuations)",
  appraisal: "Full 1004 + 1007 Appraisal (Appraisal Links)",
};

export function defaultValuationType(product, formData = {}) {
  if (product === "dscr" && formData.rentalHistory12 !== "yes") return "appraisal";
  return "valuation-report";
}

export function feePackage(product, formData = {}, valuationOverride) {
  if (!product || BUSINESS_PRODUCTS.includes(product)) {
    return { applicable: false, valuationType: null, items: [], knownTotal: 0 };
  }
  const valuationType = VALUATION_TYPES[valuationOverride] ? valuationOverride : defaultValuationType(product, formData);
  const keys = [valuationType === "appraisal" ? "appraisal" : "valuationReport", "creditReport"];
  const items = keys.map((key) => {
    const { linkEnv, ...rest } = FEE_ITEMS[key];
    return { key, ...rest, paid: false };
  });
  return {
    applicable: true,
    valuationType,
    valuationLabel: VALUATION_TYPES[valuationType],
    items,
    knownTotal: items.reduce((sum, item) => sum + (item.amount || 0), 0),
    appraisalRequired: valuationType === "appraisal",
  };
}

export function feeSummary(items = []) {
  return items.map((i) => `${i.label} ${i.amount ? `$${i.amount}` : "(billed by provider)"} to ${i.payee}`).join(" + ");
}

// Turns a borrower deal into an investor opportunity draft (client-safe). Uses city/state only:
// investors see the deal, not the borrower's identity or street address.
import { num } from "./underwriting";

const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
const TYPE_BY_PRODUCT = { gap: "2nd Position", emd: "EMD", transactional: "Debt" };

export function investorDraftFromDeal(deal) {
  const f = deal.form_data || {};
  const product = deal.screen_result?.productLabel || deal.product;
  const place = [deal.property_city, deal.property_state].filter(Boolean).join(", ");
  const loan = num(deal.loan_amount);
  const price = num(deal.purchase_price);
  const value = num(deal.as_is_value);
  const arv = num(f.arv);
  const rehab = num(f.rehabBudget);
  const senior = num(f.seniorLoanAmount);
  const metric = (label) => (deal.screen_result?.metrics || []).find((m) => m.label === label)?.value || "";

  const capitalStack = [];
  if (senior) capitalStack.push(["Senior loan", money(senior)]);
  if (loan) capitalStack.push([deal.product === "gap" ? "This note (2nd position)" : "This loan", money(loan)]);
  if (price && loan) capitalStack.push(["Borrower equity / other", money(Math.max(0, price + (rehab || 0) - loan - (senior || 0)))]);

  const sourcesUses = [];
  if (price) sourcesUses.push(["Purchase price", money(price)]);
  if (rehab) sourcesUses.push(["Rehab budget", money(rehab)]);
  if (value) sourcesUses.push(["As-is value", money(value)]);
  if (arv) sourcesUses.push(["After-repair value", money(arv)]);

  const summaryParts = [
    `${product}${place ? ` secured by a ${f.propertyType === "sfr" ? "single-family" : "real estate"} property in ${place}` : ""}.`,
    loan ? `Loan amount ${money(loan)}${metric("LTV") ? ` at ${metric("LTV")} LTV` : ""}${metric("ARV LTV") ? ` (${metric("ARV LTV")} of ARV)` : ""}.` : null,
    f.exitStrategy ? `Exit: ${f.exitStrategy.replace(/[.\s]+$/, "")}.` : null,
    deal.closing_date ? `Target closing ${deal.closing_date}.` : null,
  ].filter(Boolean);

  return {
    name: `${product}${place ? `: ${place}` : ""}`,
    location: place || "Colorado",
    investment_type: TYPE_BY_PRODUCT[deal.product] || "1st Position",
    target_return: "",
    term: deal.product === "dscr" ? "" : "6-12 months",
    minimum_investment: "",
    total_raise: loan ? String(loan) : "",
    ltv: metric("LTV") || metric("Total financed / cost") || "",
    summary: summaryParts.join(" "),
    capital_stack: capitalStack,
    sources_uses: sourcesUses,
    timeline: ["Investor review", "Commitments and funding", deal.closing_date ? `Target closing ${deal.closing_date}` : "Closing with title"],
  };
}

// Document checklist per program and borrower-facing deal stages (client-safe).

const ID = { key: "photo-id", label: "Photo ID", hint: "Driver's license or passport for each guarantor." };
const ENTITY = { key: "entity-docs", label: "Entity documents", hint: "Articles of organization, operating agreement and EIN letter for the borrowing entity." };
const BANK = { key: "bank-statements", label: "Bank statements", hint: "Most recent 2 months, all pages." };
const CONTRACT = { key: "purchase-contract", label: "Purchase contract", hint: "Fully executed, with all addenda." };
const INSURANCE = { key: "insurance", label: "Insurance quote or policy", hint: "Property insurance quote or declarations page." };
const TRACK = { key: "track-record", label: "Experience / REO schedule", hint: "Properties owned or completed in the last 3 years." };

export const DOC_CHECKLISTS = {
  dscr: [
    { key: "purchase-or-payoff", label: "Purchase contract or mortgage statement", hint: "Contract for a purchase; current mortgage statement for a refinance." },
    { key: "leases", label: "Lease agreements", hint: "Current signed leases for every occupied unit." },
    { key: "rent-history", label: "12-month rent history", hint: "Rent ledger or bank statements showing 12 months of rent deposits.", onlyIf: (f) => f.rentalHistory12 === "yes" },
    INSURANCE, ID, ENTITY, BANK, TRACK,
  ],
  "fix-and-flip": [CONTRACT, { key: "rehab-budget", label: "Rehab budget and scope of work", hint: "Line-item budget with contractor bids if available." }, INSURANCE, TRACK, ID, ENTITY, BANK],
  bridge: [{ key: "purchase-or-payoff", label: "Purchase contract or payoff statement", hint: "" }, { key: "exit-plan", label: "Exit plan support", hint: "Refinance term sheet, listing agreement or sale contract." }, INSURANCE, ID, ENTITY, BANK],
  gap: [CONTRACT, { key: "senior-terms", label: "Senior lender term sheet or commitment", hint: "Shows the first-position loan amount and terms." }, { key: "rehab-budget", label: "Rehab budget", hint: "If the project includes rehab." }, { key: "title-commitment", label: "Title commitment", hint: "If already opened." }, ID, ENTITY, BANK],
  transactional: [{ key: "ab-contract", label: "A-to-B purchase contract", hint: "" }, { key: "bc-contract", label: "B-to-C end buyer contract", hint: "" }, { key: "title-contact", label: "Title / escrow contact and settlement statements", hint: "Draft settlement statements for both sides if available." }, ID, ENTITY],
  emd: [CONTRACT, { key: "assignment", label: "Assignment or end buyer contract", hint: "If you already have one." }, ID, ENTITY],
  "first-position": [{ key: "purchase-or-payoff", label: "Purchase contract or payoff statement", hint: "" }, INSURANCE, { key: "rent-roll", label: "Rent roll", hint: "If the property is rented." }, ID, ENTITY, BANK],
  equipment: [{ key: "equipment-quote", label: "Equipment quote or invoice", hint: "From the seller or dealer." }, { key: "business-bank", label: "Business bank statements", hint: "Most recent 6 months." }, ID, ENTITY],
  loc: [{ key: "business-bank", label: "Business bank statements", hint: "Most recent 6 months." }, { key: "tax-return", label: "Most recent business tax return", hint: "" }, ID, ENTITY],
  fuel: [{ key: "business-bank", label: "Business bank statements", hint: "Most recent 3 months." }, { key: "authority", label: "Operating authority (MC/DOT)", hint: "" }, ID, ENTITY],
  "credit-stacking": [{ key: "business-bank", label: "Business bank statements", hint: "Most recent 3 months." }, ID, ENTITY],
};

export const OTHER_DOC = { key: "other", label: "Other documents", hint: "Anything else that helps us review the deal." };

export function checklistFor(product, formData = {}) {
  return (DOC_CHECKLISTS[product] || [ID, ENTITY]).filter((d) => !d.onlyIf || d.onlyIf(formData)).map(({ onlyIf, ...d }) => d);
}

// Borrower-facing progress. Internal statuses map to simple steps.
export const BORROWER_STAGES = ["Submitted", "Fees", "Underwriting", "Approval", "Closing"];

export function borrowerStage(deal) {
  const s = deal.status;
  if (["Declined", "Dead"].includes(s)) return { index: -1, label: "Closed", note: "This request is no longer active. Contact us with any questions." };
  if (s === "Closed") return { index: 4, label: "Closing", note: "Your loan has closed." };
  if (s === "Approved") return { index: 3, label: "Approval", note: "Your loan is approved. We will coordinate closing with title." };
  if (s === "In Underwriting" || s === "Fees Paid") return { index: 2, label: "Underwriting", note: "Your reports are being ordered and your file is in underwriting." };
  if (s === "Fees Requested" || deal.fee_status === "Requested") return { index: 1, label: "Fees", note: "Please take care of the report fees below so we can order your reports." };
  return { index: 0, label: "Submitted", note: "We received your deal and are reviewing it. Upload the documents below to speed things up." };
}

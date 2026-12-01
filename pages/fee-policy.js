import LegalPage from "../components/LegalPage";
import { PROCESSING_FEES } from "../lib/fees";

const table = (rows) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[620px] border-collapse text-left text-sm">
      <thead><tr className="border-b-2 border-[#050605] text-xs uppercase text-[#050605]"><th className="py-2 pr-4">Fee</th><th className="py-2 pr-4">Amount</th><th className="py-2 pr-4">Paid to</th><th className="py-2">When</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]} className="border-b border-[#d8d2c4] align-top">{r.map((c, i) => <td key={i} className={`py-3 ${i < 3 ? "pr-4" : ""} ${i === 0 ? "font-bold text-[#25342c]" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);

const sections = [
  ["Our approach", [
    "No fee buys an approval, a guaranteed rate or a promise of funding. Every fee is disclosed in your preliminary terms or fee request before you pay it, and loan fees are charged only when a loan closes.",
  ]],
  ["Report and processing fees", [
    table([
      ["Valuation Report", "$250", "True Point Valuations (affiliated)", "After your deal passes preliminary review, before underwriting. Invoiced by and paid directly to True Point. Non-refundable."],
      ["Full Appraisal (1004 + 1007)", "Quoted per property", "True Point Valuations (affiliated)", "Instead of the valuation report for DSCR loans without 12 months of rental history. True Point orders it through Appraisal Links and invoices you. Refundable until an appraiser accepts the order."],
      ["Credit Report", "$25", "New Vine Capital", "Collected at closing on the settlement statement. Never charged if your loan does not close."],
      ["Processing Fee: Transactional", `$${PROCESSING_FEES.transactional}`, "New Vine Capital", "Invoiced by New Vine Capital and paid before closing."],
      ["Processing Fee: EMD", `$${PROCESSING_FEES.emd}`, "New Vine Capital", "Invoiced by New Vine Capital and paid before funding."],
    ]),
    "The full appraisal fee includes the appraiser's charge through Appraisal Links plus True Point Valuations' ordering and management fee.",
  ]],
  ["Loan fees (only if your loan closes)", [
    table([
      ["Origination: Fix & Flip / Bridge", "1% of the loan amount", "New Vine Capital", "At closing, from loan proceeds or the settlement statement."],
      ["Origination: Gap / Second-Position", "0.5% of the loan amount, $1,500 minimum", "New Vine Capital", "At closing."],
      ["Origination: DSCR", "As stated in your terms", "Lender / New Vine Capital", "At closing."],
      ["Funding fee: Transactional", "2% of the funded amount per 24 hours", "New Vine Capital", "At closing, under your funding agreement."],
      ["Funding fee: EMD", "25%-50% of the EMD amount, set in your terms", "New Vine Capital", "Under your EMD agreement."],
      ["Transactional / EMD origination", "None", "", ""],
    ]),
    "Interest rates, final fees and any third-party closing costs (title, recording, insurance) are set out in your loan documents and settlement statement.",
  ]],
  ["Refunds", [
    [
      "Valuation Report: paid directly to True Point Valuations and non-refundable, including if your deal is declined or withdrawn. New Vine Capital does not collect or refund this fee.",
      "Full Appraisal: refundable until the order is accepted by an appraiser. Once an appraiser accepts the order, the fee is non-refundable. Refunds are issued by True Point Valuations.",
      "Credit Report: collected only at closing, so there is nothing to refund if the loan does not close.",
      "Processing Fee: refunded in full if New Vine Capital declines or cannot fund your transaction for reasons other than your actions. It is non-refundable if you withdraw after documents are prepared, or if the transaction does not close because of inaccurate information you provided or a failure of your contract or end buyer.",
      "Origination and funding fees: charged only when a loan closes or funds; never charged in advance.",
    ],
    "To request a refund of a New Vine Capital fee, email deals@newvinecapital.com with your name, property address and the fee. We respond within 5 business days and issue approved refunds within 10 business days to the original payment method.",
  ]],
  ["Payment methods and disputes", [
    "Fees are paid by the method stated on each invoice. New Vine Capital does not store card or bank account numbers on its website; payments are handled by the invoicing provider. We never ask you to pay loan payments by credit card.",
    "If you have a billing question or believe you were charged in error, contact us before disputing a payment with your bank or card issuer so we can resolve it quickly.",
  ]],
];

export default function FeePolicy() {
  return <LegalPage path="/fee-policy" eyebrow="Legal" title="Fee & Refund Policy" intro="Every fee New Vine Capital charges, who it is paid to, when it is due and when it is refundable." sections={sections} />;
}

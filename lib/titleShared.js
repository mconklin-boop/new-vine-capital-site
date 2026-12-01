// Cornerstone Settlement Group title workspace: constants and email templates (client-safe).

export const TITLE_STATUSES = ["Opened", "Title Ordered", "Commitment Received", "Clearing Title", "Clear to Close", "Signing Scheduled", "Closed", "Recorded", "Cancelled"];
export const TRANSACTION_TYPES = ["Purchase", "Refinance", "Double Close", "Cash Purchase"];
export const PARTY_ROLES = ["Buyer / Borrower", "Seller", "Lender", "Buyer Agent", "Seller Agent", "Wholesaler", "Attorney", "Other"];
export const TITLE_DOC_LABELS = ["Purchase Contract", "Assignment", "Title Commitment", "Payoff Statement", "Vesting / Entity Docs", "Insurance Binder", "Settlement Statement", "Closing Package", "Recorded Documents", "Title Policy", "Other"];

export const CHECKLIST = [
  ["order_title", "Title ordered with title company"],
  ["commitment", "Title commitment received"],
  ["commitment_sent", "Commitment sent to lender"],
  ["emd", "EMD received in escrow"],
  ["payoffs", "Payoffs ordered"],
  ["vesting", "Vesting / entity docs received"],
  ["insurance", "Insurance binder received"],
  ["settlement", "Settlement statement prepared"],
  ["settlement_approved", "Settlement statement approved"],
  ["ctc", "Clear to close from lender"],
  ["signing", "Signing scheduled"],
  ["funded", "Funded and disbursed"],
  ["recorded", "Deed / deed of trust recorded"],
  ["policy", "Final title policy issued"],
];

export const money = (v) => (v || v === 0 ? `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "");
export const fullAddress = (f) => [f.property_address, f.property_city, [f.property_state, f.property_zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
const day = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "TBD");
const when = (v) => (v ? new Date(v).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "TBD");

const SIGNATURE = (s) => ["", "Cornerstone Settlement Group", [s.cornerstone_phone, s.sender_email].filter(Boolean).join(" · ")].join("\n");
const WIRE_WARNING = (phone) => `WIRE FRAUD WARNING: Cornerstone Settlement Group will never send or change wire instructions by email. Before sending any funds, call us${phone ? ` at ${phone}` : ""} using a number you know is ours to verify the instructions.`;

// Template id -> { label, roles (default recipients), build(file, settings) -> { subject, body } }
export const TITLE_TEMPLATES = {
  intro: {
    label: "Title opened (to buyer/borrower and seller)",
    roles: ["Buyer / Borrower", "Seller"],
    build: (f, s) => ({
      subject: `Title opened: ${fullAddress(f)} (File ${f.file_number})`,
      body: [
        "Hello,",
        "",
        `Cornerstone Settlement Group has opened title for ${fullAddress(f)}. Your file number is ${f.file_number}. We will be your point of contact for title, earnest money, signing and closing.`,
        "",
        `Target closing date: ${day(f.closing_date)}`,
        "",
        "Please reply with any payoff information, entity documents for the buyer or seller, and the best contact for scheduling your signing.",
        "",
        WIRE_WARNING(s.cornerstone_phone),
        SIGNATURE(s),
      ].join("\n"),
    }),
  },
  emd: {
    label: "Earnest money request (to buyer)",
    roles: ["Buyer / Borrower"],
    build: (f, s) => ({
      subject: `Earnest money due: ${fullAddress(f)} (File ${f.file_number})`,
      body: [
        "Hello,",
        "",
        `Earnest money of ${money(f.emd_amount) || "the amount in your contract"} is due to Cornerstone Settlement Group for ${fullAddress(f)}${f.emd_due_date ? ` by ${day(f.emd_due_date)}` : ""}.`,
        "",
        `To receive wire or ACH instructions, call Cornerstone${s.cornerstone_phone ? ` at ${s.cornerstone_phone}` : ""}. New Vine Capital borrowers can also see verified instructions in their borrower portal. We do not email wire instructions.`,
        "",
        "Once your deposit arrives, we will confirm receipt by email.",
        "",
        WIRE_WARNING(s.cornerstone_phone),
        SIGNATURE(s),
      ].join("\n"),
    }),
  },
  emd_received: {
    label: "Earnest money received (to buyer)",
    roles: ["Buyer / Borrower"],
    build: (f, s) => ({
      subject: `Earnest money received: ${fullAddress(f)} (File ${f.file_number})`,
      body: ["Hello,", "", `We received your earnest money deposit of ${money(f.emd_received_amount || f.emd_amount)} for ${fullAddress(f)}. It is held in escrow by Cornerstone Settlement Group for your transaction.`, SIGNATURE(s)].join("\n"),
    }),
  },
  signing: {
    label: "Signing scheduled (to buyer/borrower and seller)",
    roles: ["Buyer / Borrower", "Seller"],
    build: (f, s) => ({
      subject: `Signing scheduled: ${fullAddress(f)} (File ${f.file_number})`,
      body: [
        "Hello,",
        "",
        `Your signing for ${fullAddress(f)} is scheduled for ${when(f.signing_at)}${f.signing_location ? ` at ${f.signing_location}` : ""}.`,
        "",
        "Please bring a valid government-issued photo ID. If you are signing for an entity, bring your entity documents unless we already have them.",
        f.signing_notes ? `\n${f.signing_notes}` : null,
        "",
        WIRE_WARNING(s.cornerstone_phone),
        SIGNATURE(s),
      ].filter((l) => l !== null).join("\n"),
    }),
  },
  lender_update: {
    label: "Status update (to lender)",
    roles: ["Lender"],
    build: (f, s) => {
      const c = f.checklist || {};
      return {
        subject: `Title status: ${fullAddress(f)} (File ${f.file_number})`,
        body: [
          "Hello,",
          "",
          `Here is the current title status for ${fullAddress(f)}${f.lender_loan_number ? `, your loan ${f.lender_loan_number}` : ""}.`,
          "",
          `Status: ${f.status}`,
          `Title commitment: ${c.commitment ? "received" : "pending"}`,
          f.emd_amount ? `Earnest money: ${f.emd_received_at ? "received" : "pending"}` : null,
          `Settlement statement: ${c.settlement_approved ? "approved" : c.settlement ? "prepared, awaiting approval" : "pending"}`,
          `Target closing: ${day(f.closing_date)}`,
          f.signing_at ? `Signing: ${when(f.signing_at)}` : null,
          "",
          "Please send closing instructions, loan documents and your final figures to this address.",
          SIGNATURE(s),
        ].filter((l) => l !== null).join("\n"),
      };
    },
  },
  closed: {
    label: "Closed and funded (to all parties)",
    roles: ["Buyer / Borrower", "Seller", "Lender"],
    build: (f, s) => ({
      subject: `Closed: ${fullAddress(f)} (File ${f.file_number})`,
      body: ["Hello,", "", `The transaction for ${fullAddress(f)} has closed and funded. Recorded documents and the final title policy will follow once they are returned from the county and the underwriter.`, "", "Thank you for closing with Cornerstone Settlement Group.", SIGNATURE(s)].join("\n"),
    }),
  },
  custom: { label: "Custom message", roles: [], build: (f, s) => ({ subject: `${fullAddress(f)} (File ${f.file_number})`, body: ["Hello,", "", "", SIGNATURE(s)].join("\n") }) },
};

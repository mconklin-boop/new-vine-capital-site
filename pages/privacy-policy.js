import LegalPage from "../components/LegalPage";
import { COMPANY } from "../lib/company";

const sections = [
  ["Information we collect", [[
    "Contact details you give us: name, email, phone, company or entity name, and how you heard about us.",
    "Deal information: property address and type, purchase price, value, loan amount, rents, rehab budget, credit range, experience, closing dates and notes.",
    "Documents you upload to the borrower portal, such as contracts, statements, IDs and entity documents.",
    "Investor profile information for approved investors, including accreditation and onboarding details, commitments, notes and payment history.",
    "Connected bank account details when an investor chooses to link an account through Plaid: institution and account name, type, last four digits and connection status. We never receive your online banking username or password.",
    "Portal activity, such as sign-ins, document access and messages, and basic technical data like browser type and IP address used for security.",
  ]]],
  ["How we use it", [[
    "To review, screen and underwrite your deal, prepare preliminary terms, and communicate with you about it.",
    "To order valuations, appraisals and credit reports you have paid for or authorized.",
    "To run the borrower, investor and partner portals, keep records, and send notices and invoices.",
    "To match deals with lending partners and investors as described below.",
    "To prevent fraud, secure our systems, meet legal and compliance obligations, and resolve disputes.",
  ]]],
  ["How we share it", [[
    "Lending partners: when a deal fits a partner's lending criteria, the partner receives an anonymized summary (deal numbers, city and state) without your name, contact information or street address. Your full file is shared only if you consented on the deal form and the partner confirms interest.",
    "Investors: approved investors may see an anonymized summary of a deal they are invited to fund. Borrower names, contact details and street addresses are not shared with investors.",
    "Affiliated providers: True Point Valuations (valuation reports) and Cornerstone Settlement Group (title and settlement, where all of our transactions close), which are affiliated with New Vine Capital, receive the information needed to perform their services.",
    "Other service providers that help us operate, under confidentiality obligations: hosting and database (Vercel, Supabase), email delivery, payment invoicing, appraisal management (Appraisal Links, ordered through True Point Valuations), credit reporting, and bank-account linking (Plaid).",
    "Title companies, senior lenders and other parties to your transaction, as needed to close it.",
    "When required by law, legal process or to protect our rights, users or the public.",
  ]], "We do not sell personal information and do not share it for others' marketing."],
  ["Cookies", [
    "We use cookies that are necessary to keep you signed in to the portals and to protect against misuse. We do not use advertising or cross-site tracking cookies.",
  ]],
  ["Security and retention", [
    "We use access controls, encrypted connections, private document storage with expiring links, role-based portal permissions and audit logs to protect your information. No system is perfectly secure; tell us right away if you suspect unauthorized access to your account.",
    "We keep deal, loan and investor records for as long as needed to operate our business and meet legal, tax and compliance requirements, generally at least seven years after a loan or investment ends. Declined or withdrawn deal submissions are kept for at least three years.",
  ]],
  ["Your choices", [[
    "You can update your contact details through your portal or by contacting us.",
    "You can ask us to stop sharing your deal with lending partners at any time; this does not affect information already shared.",
    "You can opt out of non-transactional emails using the link in the email or by contacting us. We will still send messages about an active deal, loan or investment.",
    "You can ask for a copy of, or deletion of, your information, subject to records we must keep by law.",
    "Investors can disconnect a linked bank account in the investor portal.",
  ]]],
  ["Business users", [
    `Our Services are intended for business and investment use, not for consumers or children. ${COMPANY.brand} does not knowingly collect information from anyone under 18.`,
  ]],
  ["Changes", [
    "We may update this policy by posting a new version with a new effective date.",
  ]],
];

export default function PrivacyPolicy() {
  return <LegalPage path="/privacy-policy" eyebrow="Legal" title="Privacy Policy" intro="How New Vine Capital collects, uses, shares and protects information submitted through our website, deal form and portals." sections={sections} />;
}

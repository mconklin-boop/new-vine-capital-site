import LegalPage from "../components/LegalPage";
import { COMPANY } from "../lib/company";

const sections = [
  ["Agreement to these terms", [
    `These Terms of Service govern your use of ${COMPANY.website}, the deal submission form, and the New Vine Capital borrower, investor and partner portals (together, the "Services"). The Services are provided by ${COMPANY.legalDescription} ("New Vine Capital," "we," "us"). By using the Services you agree to these terms, our Privacy Policy, our Fee & Refund Policy and our Disclosures.`,
  ]],
  ["Business-purpose financing only", [
    "New Vine Capital provides and arranges business-purpose financing secured by non-owner-occupied investment real estate. We do not make or arrange consumer loans, loans for personal, family or household purposes, or loans secured by a property the borrower or a family member lives in or plans to live in.",
    "By submitting a deal you confirm that the financing is for business or investment purposes and that you are at least 18 years old and authorized to act for any entity you name.",
  ]],
  ["No commitment to lend", [
    "Submitting a deal is a request for review, not an application for consumer credit. Automated reviews, preliminary terms, rate ranges and estimates are based on the information you provide and are not approvals or commitments to lend.",
    "Any loan is subject to underwriting, valuation, title, credit, diligence and final written approval, and is made only on the terms of signed loan documents. We may decline any request.",
  ]],
  ["Your information and authorizations", [
    "You agree to provide accurate, complete information and to update it if it changes. Providing false or misleading information may result in your request being declined and fees being non-refundable as described in the Fee & Refund Policy.",
    "By submitting a deal and paying report fees, you authorize New Vine Capital and its service providers to obtain a credit report, order a valuation or appraisal, and verify the information you submit, including with title companies, senior lenders and other parties to the transaction.",
    "If you check the lending-partner consent box on the deal form, you authorize us to share your deal information and documents with our lending partners as described in the Privacy Policy.",
  ]],
  ["Portal accounts", [
    "Portal access is personal to you. Keep your password confidential and tell us promptly if you believe your account has been used without your permission. We may suspend or close access to protect the Services, other users or our business.",
    "Documents you upload must be your own or ones you are authorized to share, and must not contain malware or unlawful content.",
  ]],
  ["Closing", [
    "All New Vine Capital transactions close through Cornerstone Settlement Group, an affiliated title and settlement company. Closing through Cornerstone is a requirement of financing. See our Disclosures for the affiliated business disclosure.",
  ]],
  ["Fees", [
    "Fees, when they are due and when they are refundable are described in the Fee & Refund Policy. No fee is a guarantee of approval or funding. Third-party providers, such as valuation and appraisal companies, bill their own fees under their own terms.",
  ]],
  ["Brokered loans and lending partners", [
    "Some loans are funded by New Vine Capital and some are arranged with third-party lending partners. When a partner funds a loan, that partner's loan documents and terms govern, and New Vine Capital may receive compensation from the partner, the borrower or both, as disclosed in your loan documents.",
  ]],
  ["Investor portal", [
    "Information in the investor portal is provided only to approved investors and their authorized representatives. Nothing on the Services is an offer to sell or a solicitation of an offer to buy any security; any offering is made only through its offering documents. Target returns are not guaranteed, and investments may lose principal.",
  ]],
  ["Electronic communications", [
    "You agree to receive notices, terms, invoices and other communications from us electronically, by email or through the portals, and agree that electronic communications satisfy any requirement that they be in writing.",
  ]],
  ["Intellectual property and acceptable use", [
    "The Services and their content are owned by New Vine Capital or its licensors. You may not copy, scrape, reverse engineer, interfere with or misuse the Services, or use them for any unlawful purpose.",
  ]],
  ["Disclaimers and limitation of liability", [
    "The Services are provided \"as is\" and \"as available.\" To the fullest extent permitted by law, New Vine Capital disclaims all implied warranties and is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits or lost opportunities, arising from your use of the Services or any decision not to lend. Our total liability for any claim relating to the Services is limited to the fees you paid to New Vine Capital (not to third parties) for the deal at issue.",
  ]],
  ["Governing law and changes", [
    `These terms are governed by the laws of the State of ${COMPANY.state}, without regard to conflict-of-law rules. Venue for any dispute is the state or federal courts located in Denver, ${COMPANY.state}. Loan documents, if any, control over these terms for the loan they cover.`,
    "We may update these terms by posting a new version with a new effective date. Continued use of the Services after an update means you accept it.",
  ]],
];

export default function TermsOfService() {
  return <LegalPage path="/terms-of-service" eyebrow="Legal" title="Terms of Service" intro="The terms that apply when you use the New Vine Capital website, deal submission form and portals." sections={sections} />;
}

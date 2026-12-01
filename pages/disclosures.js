import LegalPage from "../components/LegalPage";
import { COMPANY } from "../lib/company";

const sections = [
  ["Who we are", [
    `New Vine Capital is a trade name of ${COMPANY.legalDescription}. New Vine Capital is not a bank, credit union or depository institution, and deposits are not accepted.`,
  ]],
  ["Business-purpose loans only", [
    "All financing offered or arranged by New Vine Capital is for business or commercial purposes and is secured by non-owner-occupied investment property. We do not make or arrange consumer loans or loans on a borrower's primary residence or second home.",
  ]],
  ["Preliminary terms are not commitments", [
    "Automated screening results, preliminary terms, rate ranges, payment estimates and estimated fees are based on information you provide and are not loan approvals or commitments to lend. Final terms are set only in signed loan documents after underwriting, valuation, title and diligence.",
  ]],
  ["Lending partners and compensation", [
    "New Vine Capital funds some loans itself and arranges others with third-party lending partners. When a partner funds your loan, New Vine Capital acts as an arranger and may be paid by the partner, by you, or both. Any compensation is disclosed in your loan documents or settlement statement.",
    "We share your deal information and documents with lending partners only with your consent, given on the deal form. Before you consent, partners receive only an anonymized summary without your name, contact information or street address.",
  ]],
  ["Affiliated business disclosure", [
    "True Point Valuations, which prepares valuation reports and orders full appraisals (through Appraisal Links, with a markup for its ordering and management services), and Cornerstone Settlement Group, a title and settlement company, are affiliated with New Vine Capital through common ownership. Because of this relationship, the referral may provide the owners with a financial or other benefit.",
    "All New Vine Capital transactions close through Cornerstone Settlement Group. Closing with Cornerstone is a condition of financing, and its title and settlement charges are shown on your settlement statement. Where a valuation is required, the type of report and provider are set by our underwriting standards and disclosed before you pay.",
  ]],
  ["Investors and securities", [
    "Nothing on this website or in our emails is an offer to sell or a solicitation of an offer to buy any security. Investment information is provided only to approved investors through the investor portal, and any offering is made only through its offering documents. Target returns are not guaranteed, past performance does not predict future results, and investments may lose principal.",
  ]],
  ["Equal Credit Opportunity Act notice", [
    "The federal Equal Credit Opportunity Act prohibits creditors from discriminating against credit applicants on the basis of race, color, religion, national origin, sex, marital status, or age (provided the applicant has the capacity to contract); because all or part of the applicant's income derives from any public assistance program; or because the applicant has in good faith exercised any right under the Consumer Credit Protection Act. The federal agency that administers compliance with this law concerning this creditor is the Federal Trade Commission, Equal Credit Opportunity, Washington, DC 20580.",
  ]],
  ["Communications", [
    "We send deal updates, terms, invoices and portal notices by email from deals@newvinecapital.com. We will never email you wire or bank instructions without confirming them by phone; if you receive changed payment instructions, call us at 720-817-4277 before sending money.",
  ]],
];

export default function Disclosures() {
  return <LegalPage path="/disclosures" eyebrow="Legal" title="Disclosures" intro="Important information about New Vine Capital's business-purpose lending, affiliated companies, lending partners and investor communications." sections={sections} />;
}

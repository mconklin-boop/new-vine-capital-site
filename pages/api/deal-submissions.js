import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { dealsInbox, escapeHtml, sendEmail, siteOrigin } from "../../lib/email";
import { ensureBorrowerAccount } from "../../lib/borrowerPortal";
import { getPortalSession } from "../../lib/portalAuth";
import { requestFees } from "../../lib/feeRequests";
import { brokerNewDeal } from "../../lib/lendingPartners";
import { feePackage } from "../../lib/fees";
import { contactTypeForDeal, logActivity, upsertContact } from "../../lib/crm";
import { ACTIVE_PRODUCTS, BUSINESS_PRODUCTS, DECISIONS, num, screenDeal } from "../../lib/underwriting";

export const config = { api: { bodyParser: { sizeLimit: "64kb" } } };

// Every field the intake form may send. Anything else is dropped.
const FIELDS = [
  "contactName", "contactEmail", "contactPhone", "companyName", "submitterRole", "referralSource",
  "product", "transactionType", "propertyAddress", "propertyCity", "propertyState", "propertyZip", "propertyType", "occupancy",
  "purchasePrice", "asIsValue", "rehabBudget", "arv", "loanAmount", "seniorLoanAmount", "seniorLender",
  "monthlyRent", "rentalHistory12", "annualTaxes", "annualInsurance", "monthlyHoa", "endBuyerPrice", "endBuyerUnderContract",
  "emdAmount", "underContract", "closingDate", "creditBand", "experienceDeals", "exitStrategy",
  "businessName", "monthsInBusiness", "annualRevenue", "useOfFunds", "notes", "partnerConsent",
];

function clean(body) {
  const out = {};
  for (const key of FIELDS) {
    const value = body?.[key];
    if (value === undefined || value === null) continue;
    const text = String(value).trim().slice(0, key === "notes" || key === "exitStrategy" || key === "useOfFunds" ? 2000 : 200);
    if (text) out[key] = text;
  }
  if (out.contactEmail) out.contactEmail = out.contactEmail.toLowerCase();
  return out;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : null;
}

function internalEmailText(lead, screen, id, origin) {
  const lines = [
    `Automatic screen: ${screen.decision} (score ${screen.score}/100)`,
    screen.decision === DECISIONS.PASS && feePackage(lead.product, lead).applicable ? "Underwriting fee request is being sent to the borrower automatically." : null,
    "",
    `Product: ${screen.productLabel}`,
    `Contact: ${lead.contactName} | ${lead.contactEmail} | ${lead.contactPhone}`,
    `Company: ${lead.companyName || "N/A"} | Role: ${lead.submitterRole || "N/A"}`,
    lead.propertyAddress ? `Property: ${[lead.propertyAddress, lead.propertyCity, lead.propertyState, lead.propertyZip].filter(Boolean).join(", ")}` : null,
    lead.businessName ? `Business: ${lead.businessName}` : null,
    "",
    "Metrics:",
    ...screen.metrics.map((m) => `  ${m.label}: ${m.value}`),
    "",
    "Flags:",
    ...(screen.flags.length ? screen.flags.map((f) => `  [${f.level.toUpperCase()}] ${f.message}`) : ["  None"]),
    "",
    `Open in Deal Pipeline: ${origin}/investor-portal/admin-deal-submissions#${id}`,
    "",
    "Internal preliminary screen only. Not an approval and not shared with the borrower.",
  ];
  return lines.filter((line) => line !== null).join("\n");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  // Spam honeypot: real visitors never fill this hidden field.
  if (req.body?.website) return res.status(200).json({ ok: true });

  const lead = clean(req.body);

  // Submitted from the borrower portal: the deal belongs to the logged-in borrower.
  let portalUser = null;
  try {
    const session = await getPortalSession(req, res, { allowBorrower: true });
    if (session?.role === "Borrower") {
      portalUser = session;
      lead.contactEmail = String(session.email || lead.contactEmail || "").toLowerCase();
      if (!lead.contactName) lead.contactName = session.name;
    }
  } catch (error) {
    console.error("Portal session check failed", error);
  }
  const errors = [];
  if (!lead.contactName) errors.push("Name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.contactEmail || "")) errors.push("A valid email is required.");
  if ((lead.contactPhone || "").replace(/\D/g, "").length < 10) errors.push("A valid phone number is required.");
  if (!ACTIVE_PRODUCTS.some((p) => p.value === lead.product)) errors.push("Select a financing program.");
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const screen = screenDeal(lead);
  const supabase = getSupabaseAdmin();

  let id;
  try {
    const { data, error } = await supabase.from("deal_submissions").insert({
      contact_name: lead.contactName,
      contact_email: lead.contactEmail,
      contact_phone: lead.contactPhone,
      company_name: lead.companyName || lead.businessName || null,
      submitter_role: lead.submitterRole || null,
      referral_source: lead.referralSource || null,
      product: lead.product,
      transaction_type: lead.transactionType || null,
      property_address: lead.propertyAddress || null,
      property_city: lead.propertyCity || null,
      property_state: lead.propertyState || null,
      property_zip: lead.propertyZip || null,
      property_type: lead.propertyType || null,
      occupancy: lead.occupancy || null,
      loan_amount: num(lead.loanAmount),
      purchase_price: num(lead.purchasePrice),
      as_is_value: num(lead.asIsValue),
      closing_date: validDate(lead.closingDate),
      form_data: lead,
      screen_result: screen,
      screen_decision: screen.decision,
      screen_score: screen.score,
      user_agent: String(req.headers["user-agent"] || "").slice(0, 300),
    }).select("id").single();
    if (error) throw error;
    id = data.id;
  } catch (error) {
    console.error("Deal submission save failed", error);
    return res.status(500).json({ error: "We could not save your submission. Please call 720-817-4277 or email deals@newvinecapital.com." });
  }

  const integrationErrors = [];
  const update = { updated_at: new Date().toISOString() };
  const origin = siteOrigin(req);
  const notifyTo = dealsInbox();

  try {
    await sendEmail({
      to: notifyTo,
      subject: `[${screen.decision}] New ${screen.productLabel} deal: ${lead.contactName}`,
      text: internalEmailText(lead, screen, id, origin),
      replyTo: lead.contactEmail,
    });
    update.notification_sent_at = new Date().toISOString();
  } catch (error) {
    integrationErrors.push({ key: "notificationEmail", message: error.message });
  }

  // Borrower portal: create or link the borrower's login, then send one confirmation email
  // with the portal button. If the portal step fails the borrower still gets a confirmation.
  let portal = null;
  try {
    portal = portalUser
      ? { userId: portalUser.id, isNew: false, link: `${origin}/borrower/deals/${id}` }
      : await ensureBorrowerAccount(supabase, { email: lead.contactEmail, name: lead.contactName, phone: lead.contactPhone, company: lead.companyName || lead.businessName }, origin);
    update.borrower_user_id = portal.userId;
    update.portal_invited_at = new Date().toISOString();
  } catch (error) {
    integrationErrors.push({ key: "borrowerPortal", message: error.message });
  }

  try {
    const first = escapeHtml(lead.contactName.split(" ")[0]);
    const portalButton = portal?.link
      ? `<p style="margin:22px 0"><a href="${escapeHtml(portal.link)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">${portal.isNew ? "Set Up Your Borrower Portal" : "Open Your Borrower Portal"}</a></p><p>${portal.isNew ? "Create your password to track your deal, upload documents, see any fees and message our team." : "This deal has been added to your existing portal account."}</p>`
      : "<p>If anything changes or you have documents to add, reply to this email or call 720-817-4277.</p>";
    await sendEmail({
      to: lead.contactEmail,
      subject: "We received your deal | New Vine Capital",
      replyTo: notifyTo,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px"><p>Hi ${first},</p><p>Thanks for sending your ${escapeHtml(screen.productLabel)} request to New Vine Capital. Our team will review it and follow up with next steps.</p>${portalButton}<p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p><p style="font-size:12px;color:#666">This confirms receipt only. It is not a loan approval or commitment. All financing is subject to underwriting and final approval.</p></div>`,
      text: [
        `Hi ${lead.contactName.split(" ")[0]},`,
        "",
        `Thanks for sending your ${screen.productLabel} request to New Vine Capital. Our team will review it and follow up with next steps.`,
        "",
        portal?.link ? `Use the "${portal.isNew ? "Set Up Your Borrower Portal" : "Open Your Borrower Portal"}" button in this email to track your deal and upload documents.` : "If you have documents to add, reply to this email or call 720-817-4277.",
        "",
        "New Vine Capital",
        "deals@newvinecapital.com | 720-817-4277",
        "",
        "This confirms receipt only. It is not a loan approval or commitment. All financing is subject to underwriting and final approval.",
      ].join("\n"),
    });
    update.confirmation_sent_at = new Date().toISOString();
  } catch (error) {
    integrationErrors.push({ key: "confirmationEmail", message: error.message });
  }

  try {
    const contactId = await upsertContact(supabase, {
      email: lead.contactEmail,
      name: lead.contactName,
      phone: lead.contactPhone,
      company: lead.companyName || lead.businessName,
      contactType: contactTypeForDeal(lead, BUSINESS_PRODUCTS.includes(lead.product)),
      source: lead.referralSource ? `Deal submission (${lead.referralSource})` : "Deal submission",
    });
    update.contact_id = contactId;
    await logActivity(supabase, {
      contactId,
      type: "deal_submitted",
      summary: `Submitted ${screen.productLabel} deal: ${screen.decision} (${screen.score}/100)`,
      body: lead.propertyAddress || lead.businessName || null,
      metadata: { dealSubmissionId: id, product: lead.product, decision: screen.decision, loanAmount: num(lead.loanAmount) },
      createdBy: "system",
    });
  } catch (error) {
    integrationErrors.push({ key: "crm", message: error.message });
  }

  update.integration_errors = integrationErrors;
  const { error: updateError } = await supabase.from("deal_submissions").update(update).eq("id", id);
  if (updateError) console.error("Deal submission integration update failed", updateError);
  if (integrationErrors.length) console.error("Deal submission integration errors", integrationErrors);

  // The borrower only learns that the submission was received, never the screen result.
  // Qualified at submission: send the underwriting fee request (and True Point invoice) now.
  // Deals that need review wait for an admin to send it from the Deal Pipeline.
  if (screen.decision === DECISIONS.PASS && feePackage(lead.product, lead).applicable) {
    try {
      const { data: saved } = await supabase.from("deal_submissions").select("*").eq("id", id).single();
      const { update: feeUpdate, emailError, invoiceError } = await requestFees(supabase, saved, { by: "auto (pre-qualified)" });
      const notes = [emailError && { key: "feeEmail", message: emailError }, invoiceError && { key: "truePointInvoice", message: invoiceError }].filter(Boolean);
      await supabase.from("deal_submissions").update({ ...feeUpdate, integration_errors: [...integrationErrors, ...notes] }).eq("id", id);
    } catch (error) {
      console.error("Automatic fee request failed", error);
      await supabase.from("deal_submissions").update({ integration_errors: [...integrationErrors, { key: "autoFeeRequest", message: error.message }] }).eq("id", id);
    }
  }

  // Lending partners: matching partners on auto-send get an anonymized summary now.
  try {
    const { data: saved } = await supabase.from("deal_submissions").select("*").eq("id", id).single();
    const { sent, failed } = await brokerNewDeal(supabase, saved, origin);
    if (sent.length || failed.length) {
      await sendEmail({
        to: notifyTo,
        subject: `[Partners] ${lead.contactName}'s ${screen.productLabel} deal sent to ${sent.length} partner${sent.length === 1 ? "" : "s"}`,
        text: [sent.length ? `Summary sent to: ${sent.join(", ")}` : null, failed.length ? `Failed to send to: ${failed.join(", ")} (resend from the deal file)` : null, "", `Deal: ${origin}/investor-portal/admin-deals/${id}`].filter((l) => l !== null).join("\n"),
      }).catch((e) => console.error("Partner summary notice failed", e));
    }
  } catch (error) {
    console.error("Partner brokering failed", error);
  }

  return res.status(200).json({ ok: true, id });
}

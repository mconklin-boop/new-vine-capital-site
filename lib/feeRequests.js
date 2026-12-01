// Underwriting fee requests and payment tracking (server-side only).
// No card processing happens on the website: each fee links to its provider's payment page
// when one is configured, and admins mark fees paid in the Deal Pipeline.

import { logActivity } from "./crm";
import { dealsInbox, escapeHtml, sendEmail, siteOrigin } from "./email";
import { emailBorrowerStageChange, emailTeam } from "./borrowerPortal";
import { FEE_ITEMS, feePackage, feeSummary, isUpfront } from "./fees";
import { createValuationInvoice, truePointInvoicingEnabled } from "./truePointInvoices";
import { preliminaryTerms } from "./terms";

const PRE_FEE_STATUSES = ["New", "Contacted", "Terms Sent", "Fees Requested"];

function payLink(key) {
  const env = FEE_ITEMS[key]?.linkEnv;
  const url = env ? process.env[env] : null;
  return url && /^https:\/\//.test(url) ? url : null;
}

export function missingPaymentLinks(items = []) {
  return items.filter((i) => FEE_ITEMS[i.key]?.linkEnv && !i.invoiceUrl && !payLink(i.key)).map((i) => i.label);
}

const money = (n) => `$${Number(n).toLocaleString("en-US")}`;

export async function requestFees(supabase, deal, { valuationType, by }) {
  const pkg = feePackage(deal.product, deal.form_data || {}, deal.fee_status === "Requested" ? deal.valuation_type : valuationType);
  if (!pkg.applicable) throw new Error("Underwriting fees do not apply to business financing requests.");
  // On a resend, keep fees already marked paid and only ask for what is still open.
  const prior = Object.fromEntries((deal.fee_items || []).map((i) => [i.key, i]));
  pkg.items = pkg.items.map((i) => {
    const p = prior[i.key] || {};
    const keep = p.invoiceId ? { invoiceId: p.invoiceId, invoiceUrl: p.invoiceUrl } : {};
    return p.paid ? { ...i, ...keep, paid: true, paid_at: p.paid_at } : { ...i, ...keep };
  });

  // Valuation report: create a per-deal invoice in True Point's Stripe account (once per deal).
  const valuation = pkg.items.find((i) => i.key === "valuationReport" && !i.paid && !i.invoiceId);
  let invoiceError = null;
  if (valuation && truePointInvoicingEnabled()) {
    try {
      const { invoiceId, invoiceUrl } = await createValuationInvoice(deal, valuation.amount);
      valuation.invoiceId = invoiceId;
      valuation.invoiceUrl = invoiceUrl;
    } catch (error) {
      // Fall back to the general True Point payment link; the admin sees why.
      invoiceError = error.message;
      console.error("True Point invoice creation failed", error);
    }
  }
  const openItems = pkg.items.filter((i) => !i.paid && isUpfront(i));
  const closingItems = pkg.items.filter((i) => i.atClosing);

  const first = String(deal.contact_name || "").split(" ")[0] || "there";
  const productLabel = deal.screen_result?.productLabel || deal.product;
  const property = deal.property_address ? ` for ${deal.property_address}` : "";

  const terms = preliminaryTerms(deal);
  const termsHtml = terms ? `<p style="margin:22px 0 6px;font-weight:bold">Your preliminary terms</p>
<table style="border-collapse:collapse;font-size:14px;width:100%">${terms.rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;border-bottom:1px solid #eee;color:#555;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0;border-bottom:1px solid #eee"><strong>${escapeHtml(v)}</strong></td></tr>`).join("")}</table>
<p style="font-size:12px;color:#666;margin:8px 0 18px">${escapeHtml(terms.note)}</p>
<p style="margin:18px 0 6px;font-weight:bold">Next step: fees</p>` : "";

  const blocks = openItems.map((item) => {
    const link = item.key === "valuationReport" ? null : payLink(item.key);
    const price = item.amount ? money(item.amount) : item.key === "appraisal" ? "quoted for your property" : "billed directly";
    let how;
    if (item.key === "valuationReport") {
      how = item.invoiceId
        ? "True Point Valuations has emailed you an invoice for this fee. Pay it directly from that email."
        : "True Point Valuations will email you an invoice for this fee. Pay it directly from that email.";
    } else if (item.key === "appraisal") {
      how = `Because the property does not have 12 months of verifiable rental income, a full appraisal (Form 1004 with a 1007 rent schedule) is required. True Point Valuations ${item.invoiceId ? "has emailed you an invoice for the appraisal fee" : "will email you an invoice for the appraisal fee once it is quoted for your property"}. Pay it directly from that email.`;
    } else if (item.key === "processingFee") {
      how = link
        ? "This New Vine Capital processing fee must be paid before closing."
        : "New Vine Capital will send you an invoice for this processing fee with payment instructions. It must be paid before closing.";
    } else if (link) {
      how = null;
    } else {
      how = `${item.payee} will send you a secure payment link separately.`;
    }
    return { item, link, price, how };
  });

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px">
<p>Hi ${escapeHtml(first)},</p>
<p>Thank you for submitting your ${escapeHtml(productLabel)} request${escapeHtml(property)}. Your deal has passed our preliminary review${terms ? ". Your preliminary terms are below, and the next step is underwriting" : ", and the next step is underwriting"}. Please take care of the following fees so we can order your reports:</p>
${termsHtml}${blocks.map(({ item, link, price, how }) => `<div style="border:1px solid #ddd;padding:14px 16px;margin:12px 0">
<p style="margin:0;font-weight:bold">${escapeHtml(item.label)}: ${escapeHtml(price)}</p>
<p style="margin:4px 0 0;color:#555;font-size:13px">Paid to ${escapeHtml(item.payee)}</p>
${link ? `<p style="margin:12px 0 0"><a href="${escapeHtml(link)}" style="background:#d5ad62;color:#11100b;padding:11px 20px;text-decoration:none;font-weight:bold;display:inline-block">Pay ${escapeHtml(item.label)} Fee</a></p>` : ""}
${how ? `<p style="margin:10px 0 0">${escapeHtml(how)}</p>` : ""}
</div>`).join("")}
${closingItems.length ? `<p>${escapeHtml(closingItems.map((i) => `${i.label} ($${i.amount})`).join(", "))}: nothing to pay now. This is collected at closing on your settlement statement.</p>` : ""}
<p>Once payment is received we will order the reports and continue underwriting. Reply to this email or call 720-817-4277 with any questions.</p>
<p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p>
${openItems.some((i) => i.affiliated) ? `<p style="font-size:12px;color:#666">Disclosure: True Point Valuations is affiliated with New Vine Capital through common ownership.</p>` : ""}
<p style="font-size:12px;color:#666">This is not a loan approval or commitment. All financing is subject to underwriting, valuation, title review and final approval. See our <a href="${siteOrigin()}/fee-policy">Fee &amp; Refund Policy</a>.</p>
</div>`;

  const text = [
    `Hi ${first},`,
    "",
    `Thank you for submitting your ${productLabel} request${property}. Your deal has passed our preliminary review${terms ? ". Your preliminary terms are below, and the next step is underwriting" : ", and the next step is underwriting"}. Please take care of the following fees:`,
    "",
    ...(terms ? ["YOUR PRELIMINARY TERMS", ...terms.rows.map(([k, v]) => `  ${k}: ${v}`), "", terms.note, "", "NEXT STEP: FEES"] : []),
    ...blocks.flatMap(({ item, link, price, how }) => [
      `- ${item.label}: ${price} (paid to ${item.payee})`,
      link ? `  Use the "Pay ${item.label} Fee" button in this email.` : null,
      how ? `  ${how}` : null,
    ]).filter(Boolean),
    closingItems.length ? "" : null,
    closingItems.length ? `${closingItems.map((i) => `${i.label} ($${i.amount})`).join(", ")}: nothing to pay now; collected at closing on your settlement statement.` : null,
    "",
    "Once payment is received we will order the reports and continue underwriting.",
    "",
    "New Vine Capital | deals@newvinecapital.com | 720-817-4277",
    "",
    openItems.some((i) => i.affiliated) ? "Disclosure: True Point Valuations is affiliated with New Vine Capital through common ownership." : null,
    "This is not a loan approval or commitment. All financing is subject to underwriting and final approval.",
    `Fee & Refund Policy: ${siteOrigin()}/fee-policy`,
  ].filter((l) => l !== null).join("\n");

  let emailError = null;
  try {
    await sendEmail({ to: deal.contact_email, subject: terms ? `Your preliminary terms: ${productLabel}` : `Next step: underwriting fees for your ${productLabel} request`, html, text, replyTo: dealsInbox() });
  } catch (error) {
    // Still save the fee request (and any invoice just created) so a resend reuses it.
    emailError = error.message;
  }

  const update = {
    valuation_type: pkg.valuationType,
    fee_items: pkg.items,
    fee_status: "Requested",
    fee_requested_at: new Date().toISOString(),
    fee_paid_at: null,
    updated_at: new Date().toISOString(),
  };
  if (PRE_FEE_STATUSES.includes(deal.status)) update.status = "Fees Requested";

  if (deal.contact_id && !emailError) {
    await logActivity(supabase, {
      contactId: deal.contact_id,
      type: "email",
      summary: `${terms ? "Preliminary terms + " : ""}underwriting fee request sent: ${feeSummary(openItems)}`,
      metadata: { dealSubmissionId: deal.id },
      createdBy: by || "system",
    });
  }
  // Appraisals are priced per property: remind the team to quote it and send True Point's invoice.
  const unpricedAppraisal = openItems.find((i) => i.key === "appraisal" && !i.invoiceId);
  if (unpricedAppraisal && !(deal.fee_items || []).some((i) => i.key === "appraisal")) {
    await emailTeam(`[Appraisal] Price and invoice: ${deal.contact_name} ${productLabel}`, [
      `${deal.contact_name}'s ${productLabel} deal${property} needs a full 1004 + 1007 appraisal.`,
      "Get the Appraisal Links quote, then enter the marked-up price on the deal file and click Send Appraisal Invoice. True Point's Stripe emails the borrower the invoice.",
      "",
      `Deal: ${siteOrigin()}/investor-portal/admin-deals/${deal.id}`,
    ]).catch((e) => console.error("Appraisal reminder failed", e));
  }
  return { update, missingLinks: missingPaymentLinks(openItems), invoiceError, emailError, needsAppraisalPrice: Boolean(unpricedAppraisal) };
}

// Creates True Point's Stripe invoice for the full appraisal once the admin enters the marked-up price.
export async function sendAppraisalInvoice(supabase, deal, { amount, by }) {
  const price = Math.round(Number(String(amount ?? "").replace(/[$,\s]/g, "")) * 100) / 100;
  if (!Number.isFinite(price) || price <= 0) throw new Error("Enter the appraisal price.");
  const items = (deal.fee_items || []).map((i) => ({ ...i }));
  const item = items.find((i) => i.key === "appraisal");
  if (!item) throw new Error("This deal does not have an appraisal fee. Send the fee request with the Full Appraisal option first.");
  if (item.paid) throw new Error("The appraisal fee is already paid.");
  if (item.invoiceId) throw new Error("An appraisal invoice was already sent. Void it in True Point's Stripe before sending a new one.");
  if (!truePointInvoicingEnabled()) throw new Error("True Point invoicing is not connected.");
  const { invoiceId, invoiceUrl } = await createValuationInvoice(deal, price, { key: "appraisal", label: "Full Appraisal (1004 + 1007)" });
  Object.assign(item, { amount: price, invoiceId, invoiceUrl });
  const { data, error } = await supabase.from("deal_submissions").update({ fee_items: items, updated_at: new Date().toISOString() }).eq("id", deal.id).select("*").single();
  if (error) throw error;
  if (deal.contact_id) {
    await logActivity(supabase, { contactId: deal.contact_id, type: "email", summary: `True Point appraisal invoice sent: ${money(price)}`, metadata: { dealSubmissionId: deal.id, invoiceId }, createdBy: by || "system" }).catch(() => {});
  }
  return data;
}

// Mark one fee paid / unpaid. When every fee is paid, the deal moves to Fees Paid and the
// deals inbox gets the next steps.
export async function setFeePaid(supabase, deal, { key, paid, by }) {
  const items = (deal.fee_items || []).map((i) => (i.key === key ? { ...i, paid: Boolean(paid), paid_at: paid ? new Date().toISOString() : null } : i));
  if (!items.some((i) => i.key === key)) throw new Error("Unknown fee.");
  const upfront = items.filter(isUpfront);
  const allPaid = upfront.length > 0 && upfront.every((i) => i.paid);
  const wasPaid = deal.fee_status === "Paid";

  const update = { fee_items: items, fee_status: allPaid ? "Paid" : "Requested", fee_paid_at: allPaid ? new Date().toISOString() : null, updated_at: new Date().toISOString() };
  if (allPaid && PRE_FEE_STATUSES.includes(deal.status)) update.status = "Fees Paid";
  if (!allPaid && deal.status === "Fees Paid") update.status = "Fees Requested";

  const { data, error } = await supabase.from("deal_submissions").update(update).eq("id", deal.id).select("*").single();
  if (error) throw error;

  const item = items.find((i) => i.key === key);
  if (deal.contact_id) {
    await logActivity(supabase, { contactId: deal.contact_id, type: "status_change", summary: `${item.label} fee marked ${paid ? "paid" : "unpaid"}`, metadata: { dealSubmissionId: deal.id }, createdBy: by || "admin" });
  }

  if (allPaid && !wasPaid) {
    const appraisal = deal.valuation_type === "appraisal";
    const productLabel = deal.screen_result?.productLabel || deal.product;
    try {
      await sendEmail({
        to: dealsInbox(),
        subject: `[Fees Paid] ${deal.contact_name}: ${productLabel}`,
        text: [
          `Up-front underwriting fees are paid for ${deal.contact_name}.`,
          `Deal: ${productLabel}${deal.property_address ? `, ${deal.property_address}` : ""}`,
          "",
          "Next steps:",
          "  1. Pull the credit report. The $25 fee is collected at closing: add it to the Cornerstone settlement statement.",
          appraisal ? "  2. Have True Point order the 1004 + 1007 appraisal through Appraisal Links." : "  2. Order the valuation report from True Point Valuations.",
          "  3. Move the deal to In Underwriting.",
        ].join("\n"),
      });
    } catch (e) {
      console.error("Fees paid notification failed", e);
    }
  }
  if (update.status === "Fees Paid" && deal.status !== "Fees Paid") {
    try {
      const result = await emailBorrowerStageChange(data, "Fees Paid", siteOrigin());
      if (result.sent && deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "email", summary: `Borrower emailed: ${result.subject}`, metadata: { dealSubmissionId: deal.id }, createdBy: "system" });
    } catch (e) {
      console.error("Borrower fees-paid email failed", e);
    }
  }
  return { submission: data, allPaid };
}

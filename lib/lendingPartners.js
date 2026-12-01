// Lending partner matching and deal brokering (server-side only).
//
// New deals are checked against every active partner's criteria. Matching partners with a
// broker/fee agreement on file and auto-send on get a SUMMARY right away: deal numbers, city
// and state only, no borrower name, contact info or street address. The partner clicks
// through to Interested / Pass. The full file (borrower, address, documents) goes out only
// when an admin sends it from the deal file, and only if the borrower consented to sharing.

import { logActivity } from "./crm";
import { dealsInbox, escapeHtml, sendEmail } from "./email";
import { num } from "./underwriting";
import { PARTNER_PRODUCTS, dealSummaryRows, matchPartner } from "./partnerMatching";
import { BORROWER_BUCKET } from "./borrowerPortal";

export { PARTNER_PRODUCTS, PROPERTY_TYPES, MATCH_STATUSES, matchPartner, dealSummaryRows } from "./partnerMatching";

const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;

function newToken() {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

function partnerSubject(deal) {
  const loan = num(deal.loan_amount);
  return `New deal from New Vine Capital: ${deal.screen_result?.productLabel || deal.product}${loan ? `, ${money(loan)}` : ""}${deal.property_state ? `, ${[deal.property_city, deal.property_state].filter(Boolean).join(", ")}` : ""}`;
}

function rowsHtml(rows) {
  return `<table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#555">${escapeHtml(k)}</td><td style="padding:4px 0"><strong>${escapeHtml(v)}</strong></td></tr>`).join("")}</table>`;
}

async function emailPartnerSummary(partner, deal, token, origin) {
  const rows = dealSummaryRows(deal);
  const href = `${origin}/partner/${token}`;
  const first = String(partner.contact_name || "").split(" ")[0] || "there";
  await sendEmail({
    to: partner.email,
    subject: partnerSubject(deal),
    replyTo: dealsInbox(),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:600px"><p>Hi ${escapeHtml(first)},</p><p>New Vine Capital has a deal that fits your lending criteria. Borrower details and the full file are available once you confirm interest.</p>${rowsHtml(rows)}<p style="margin:22px 0"><a href="${escapeHtml(href)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">Interested / Pass</a></p><p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p><p style="font-size:12px;color:#666">Borrower-provided information, not verified. Confidential: for evaluating this loan only. Submitted under your broker agreement with New Vine Capital.</p></div>`,
    text: [`Hi ${first},`, "", "New Vine Capital has a deal that fits your lending criteria. Borrower details and the full file are available once you confirm interest.", "", ...rows.map(([k, v]) => `${k}: ${v}`), "", `Interested / Pass: ${href}`, "", "New Vine Capital | deals@newvinecapital.com | 720-817-4277", "", "Borrower-provided information, not verified. Confidential: for evaluating this loan only. Submitted under your broker agreement with New Vine Capital."].join("\n"),
  });
}

// Send one partner the summary (creates or reuses the match row).
export async function sendSummaryToPartner(supabase, partner, deal, { origin, by }) {
  const { data: existing } = await supabase.from("partner_deal_matches").select("*").eq("partner_id", partner.id).eq("deal_id", deal.id).maybeSingle();
  const token = existing?.token || newToken();
  let status = "Sent";
  let error = null;
  try {
    await emailPartnerSummary(partner, deal, token, origin);
  } catch (e) {
    status = "Email Failed";
    error = e.message;
  }
  const row = { partner_id: partner.id, deal_id: deal.id, token, status: existing && !["Sent", "Email Failed"].includes(existing.status) ? existing.status : status, sent_by: by, sent_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  const { data, error: dbError } = await supabase.from("partner_deal_matches").upsert(row, { onConflict: "partner_id,deal_id" }).select("*").single();
  if (dbError) throw dbError;
  if (deal.contact_id && !error) {
    await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Deal summary sent to lending partner ${partner.company}`, metadata: { dealSubmissionId: deal.id, partnerId: partner.id }, createdBy: by || "system" }).catch(() => {});
  }
  return { match: data, error };
}

// Automatic step on new deals: send to every matching partner set to auto-send.
export async function brokerNewDeal(supabase, deal, origin) {
  if (!PARTNER_PRODUCTS.some((p) => p.value === deal.product)) return { sent: [], failed: [] };
  const { data: partners, error } = await supabase.from("lending_partners").select("*").eq("active", true).eq("auto_send", true).eq("agreement_on_file", true);
  if (error) throw error;
  const sent = [];
  const failed = [];
  for (const partner of partners || []) {
    if (!matchPartner(partner, deal).match) continue;
    try {
      const result = await sendSummaryToPartner(supabase, partner, deal, { origin, by: "auto (partner match)" });
      (result.error ? failed : sent).push(partner.company);
    } catch (e) {
      failed.push(partner.company);
      console.error("Partner send failed", partner.company, e);
    }
  }
  return { sent, failed };
}

// Full file to an interested partner: borrower contact, address, form data and 7-day document links.
export async function sendFullPackage(supabase, matchId, { by }) {
  const { data: match, error } = await supabase.from("partner_deal_matches").select("*, lending_partners(*), deal_submissions(*)").eq("id", matchId).single();
  if (error || !match) throw new Error("Match not found.");
  const partner = match.lending_partners;
  const deal = match.deal_submissions;
  if (deal.form_data?.partnerConsent !== "yes") throw new Error("The borrower did not consent to sharing their information with lending partners. Get written consent before sending the full file.");

  const { data: docs } = await supabase.from("borrower_documents").select("*").eq("deal_id", deal.id).neq("status", "Needs Revision").order("created_at");
  const links = [];
  for (const doc of docs || []) {
    const { data } = await supabase.storage.from(BORROWER_BUCKET).createSignedUrl(doc.storage_path, 7 * 24 * 3600);
    if (data?.signedUrl) links.push([`${doc.label}: ${doc.file_name}`, data.signedUrl]);
  }
  const borrowerRows = [
    ["Borrower", deal.contact_name],
    ["Company", deal.company_name],
    ["Email", deal.contact_email],
    ["Phone", deal.contact_phone],
    ["Property", [deal.property_address, deal.property_city, deal.property_state, deal.property_zip].filter(Boolean).join(", ")],
    ["Senior lender", deal.form_data?.seniorLender],
    ["Notes", deal.form_data?.notes],
  ].filter(([, v]) => v);
  const rows = [...borrowerRows, ...dealSummaryRows(deal)];
  const first = String(partner.contact_name || "").split(" ")[0] || "there";
  await sendEmail({
    to: partner.email,
    subject: `Full file: ${partnerSubject(deal).replace("New deal from New Vine Capital: ", "")}`,
    replyTo: dealsInbox(),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:600px"><p>Hi ${escapeHtml(first)},</p><p>Thanks for your interest. Here is the full file. Please coordinate with New Vine Capital (deals@newvinecapital.com) on terms and next steps.</p>${rowsHtml(rows)}${links.length ? `<p><strong>Documents</strong> (links expire in 7 days)</p><ul>${links.map(([n, u]) => `<li><a href="${escapeHtml(u)}">${escapeHtml(n)}</a></li>`).join("")}</ul>` : "<p>No documents uploaded yet. We will send them as they come in.</p>"}<p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p><p style="font-size:12px;color:#666">Confidential borrower information, shared with the borrower's consent for evaluating this loan only. Submitted under your broker agreement with New Vine Capital.</p></div>`,
    text: [`Hi ${first},`, "", "Thanks for your interest. Here is the full file. Please coordinate with New Vine Capital (deals@newvinecapital.com) on terms and next steps.", "", ...rows.map(([k, v]) => `${k}: ${v}`), "", links.length ? "Documents (links expire in 7 days):" : "No documents uploaded yet.", ...links.map(([n, u]) => `  ${n}: ${u}`), "", "New Vine Capital | deals@newvinecapital.com | 720-817-4277"].join("\n"),
  });
  const { data: updated } = await supabase.from("partner_deal_matches").update({ status: "Package Sent", package_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", matchId).select("*").single();
  if (deal.contact_id) {
    await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Full file sent to lending partner ${partner.company}`, metadata: { dealSubmissionId: deal.id, partnerId: partner.id }, createdBy: by }).catch(() => {});
  }
  return updated;
}

// Assigns the deal's lender: "nvc" (New Vine Capital funds it), a lending partner id, or "" to
// clear. Assigning a partner sends them the summary if they have not received it, and keeps an
// open title file's lender in sync.
export async function assignDealLender(supabase, deal, choice, { origin, by }) {
  let partner = null;
  if (choice && choice !== "nvc") {
    const { data } = await supabase.from("lending_partners").select("*").eq("id", choice).maybeSingle();
    if (!data) throw new Error("Lending partner not found.");
    partner = data;
  }
  const update = { assigned_partner_id: partner?.id || null, funding_source: partner ? "Partner" : choice === "nvc" ? "NVC" : null, updated_at: new Date().toISOString() };
  const { data: saved, error } = await supabase.from("deal_submissions").update(update).eq("id", deal.id).select("*").single();
  if (error) throw new Error(/assigned_partner_id|funding_source/.test(error.message) ? "Run supabase/title_companies.sql in Supabase to turn on lender assignment." : error.message);

  let note = partner ? `Lender: ${partner.company}.` : choice === "nvc" ? "Lender: New Vine Capital." : "Lender cleared.";
  if (partner) {
    const { data: existing } = await supabase.from("partner_deal_matches").select("status").eq("partner_id", partner.id).eq("deal_id", deal.id).maybeSingle();
    if (!existing) {
      const { error: sendError } = await sendSummaryToPartner(supabase, partner, saved, { origin, by });
      note += sendError ? ` Summary email failed: ${sendError}` : " Deal summary sent to them.";
    }
  }

  if (saved.title_file_id) {
    const lender = partner
      ? { lender_partner_id: partner.id, lender_name: partner.company, lender_contact: partner.contact_name, lender_email: partner.email, lender_phone: partner.phone }
      : choice === "nvc"
        ? { lender_partner_id: null, lender_name: "New Vine Capital", lender_contact: "Michael Conklin", lender_email: process.env.DEAL_NOTIFICATION_EMAIL || "deals@newvinecapital.com", lender_phone: "720-817-4277" }
        : { lender_partner_id: null, lender_name: null, lender_contact: null, lender_email: null, lender_phone: null };
    await supabase.from("title_files").update({ ...lender, updated_at: new Date().toISOString() }).eq("id", saved.title_file_id);
    await supabase.from("title_parties").delete().eq("file_id", saved.title_file_id).eq("role", "Lender");
    if (lender.lender_name) await supabase.from("title_parties").insert({ file_id: saved.title_file_id, role: "Lender", name: lender.lender_contact || lender.lender_name, company: lender.lender_name, email: lender.lender_email, phone: lender.lender_phone });
    await supabase.from("title_activity").insert({ file_id: saved.title_file_id, type: "note", summary: lender.lender_name ? `Lender set from deal: ${lender.lender_name}` : "Lender cleared on deal", created_by: by });
    note += " Title file updated.";
  }
  if (deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: note, metadata: { dealSubmissionId: deal.id }, createdBy: by }).catch(() => {});
  return { deal: saved, message: note };
}

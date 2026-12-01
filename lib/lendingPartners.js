// Lending partner matching and deal brokering (server-side only).
//
// New deals are checked against every active partner's criteria. Matching partners with a
// broker/fee agreement on file and auto-send on get a SUMMARY right away: deal numbers, city
// and state only, no borrower name, contact info or street address. The partner clicks
// through to Interested / Pass. The full file (borrower, address, documents) goes out only
// when an admin sends it from the deal file, and only if the borrower consented to sharing.

import crypto from "node:crypto";
import { logActivity } from "./crm";
import { dealsInbox, escapeHtml, sendEmail } from "./email";
import { CREDIT_BANDS, PRODUCTS, num } from "./underwriting";
import { BORROWER_BUCKET } from "./borrowerPortal";

export const PARTNER_PRODUCTS = PRODUCTS.filter((p) => p.group === "Real Estate");
export const PROPERTY_TYPES = [
  { value: "sfr", label: "Single family" },
  { value: "2-4", label: "2-4 units" },
  { value: "multifamily", label: "Multifamily 5+" },
  { value: "condo", label: "Condo / townhome" },
  { value: "mixed-use", label: "Mixed use" },
  { value: "commercial", label: "Commercial" },
  { value: "land", label: "Land" },
];
export const MATCH_STATUSES = ["Sent", "Interested", "Passed", "Package Sent", "Funded", "Email Failed"];

const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const label = (list, value) => list.find((i) => i.value === value)?.label || value;

function dealLtv(deal) {
  const loan = num(deal.loan_amount);
  const basis = [num(deal.purchase_price), num(deal.as_is_value)].filter((v) => v && v > 0);
  if (!loan || !basis.length) return null;
  return loan / Math.min(...basis);
}

function dealDscr(deal) {
  const metric = (deal.screen_result?.metrics || []).find((m) => m.label === "Est. DSCR");
  if (!metric) return null;
  const values = String(metric.value).split(/[–-]/).map(Number).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null; // best-case estimate; the partner prices its own rate
}

// Returns { match, reasons } where reasons explains each miss (or notes for unknowns).
export function matchPartner(partner, deal) {
  const misses = [];
  const notes = [];
  if (!partner.products?.includes(deal.product)) misses.push(`does not lend on ${label(PRODUCTS, deal.product)}`);
  const state = String(deal.property_state || "").trim().toUpperCase();
  if (partner.states?.length) {
    if (!state) notes.push("property state not provided");
    else if (!partner.states.map((s) => s.toUpperCase()).includes(state)) misses.push(`not lending in ${state}`);
  }
  if (partner.property_types?.length && deal.property_type && !partner.property_types.includes(deal.property_type)) {
    misses.push(`no ${label(PROPERTY_TYPES, deal.property_type)}`);
  }
  const loan = num(deal.loan_amount);
  if (loan) {
    if (partner.min_loan && loan < Number(partner.min_loan)) misses.push(`loan under ${money(partner.min_loan)} minimum`);
    if (partner.max_loan && loan > Number(partner.max_loan)) misses.push(`loan over ${money(partner.max_loan)} maximum`);
  } else if (partner.min_loan || partner.max_loan) notes.push("loan amount not provided");
  if (partner.max_ltv) {
    const ltv = dealLtv(deal);
    if (ltv === null) notes.push("LTV unknown");
    else if (ltv > Number(partner.max_ltv)) misses.push(`LTV ${pct(ltv)} over ${pct(partner.max_ltv)}`);
  }
  if (partner.min_credit) {
    const band = CREDIT_BANDS.find((b) => b.value === deal.form_data?.creditBand);
    if (!band || band.floor === null) notes.push("credit unknown");
    else if (band.floor < Number(partner.min_credit)) misses.push(`credit ${band.label} under ${partner.min_credit}`);
  }
  if (partner.min_dscr && deal.product === "dscr") {
    const dscr = dealDscr(deal);
    if (dscr === null) notes.push("DSCR unknown");
    else if (dscr < Number(partner.min_dscr)) misses.push(`DSCR ${dscr.toFixed(2)} under ${partner.min_dscr}`);
  }
  return { match: misses.length === 0, reasons: misses.length ? misses : notes };
}

// Anonymized deal summary: what a partner sees before saying they are interested.
export function dealSummaryRows(deal) {
  const f = deal.form_data || {};
  const rows = [
    ["Program", deal.screen_result?.productLabel || label(PRODUCTS, deal.product)],
    ["Transaction", f.transactionType],
    ["Location", [deal.property_city, deal.property_state, deal.property_zip].filter(Boolean).join(", ")],
    ["Property type", deal.property_type ? label(PROPERTY_TYPES, deal.property_type) : null],
    ["Occupancy", f.occupancy],
    ["Loan amount", num(deal.loan_amount) ? money(num(deal.loan_amount)) : null],
    ["Purchase price", num(deal.purchase_price) ? money(num(deal.purchase_price)) : null],
    ["As-is value", num(deal.as_is_value) ? money(num(deal.as_is_value)) : null],
    ["Rehab budget", num(f.rehabBudget) ? money(num(f.rehabBudget)) : null],
    ["ARV", num(f.arv) ? money(num(f.arv)) : null],
    ["Senior loan", num(f.seniorLoanAmount) ? money(num(f.seniorLoanAmount)) : null],
    ["Monthly rent", num(f.monthlyRent) ? money(num(f.monthlyRent)) : null],
    ["Credit range", f.creditBand ? label(CREDIT_BANDS, f.creditBand) : null],
    ["Experience (deals, 3 yrs)", f.experienceDeals],
    ["Target closing", deal.closing_date],
    ["Exit strategy", f.exitStrategy],
  ];
  for (const m of deal.screen_result?.metrics || []) {
    if (["LTV", "LTC", "ARV LTV", "Est. DSCR", "Total financed / cost", "Spread", "EMD / price"].includes(m.label)) rows.push([m.label, m.value]);
  }
  return rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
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
  const token = existing?.token || crypto.randomBytes(24).toString("base64url");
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

// Cornerstone Settlement Group title files (server-side only).
// Cornerstone is the transaction coordinator and the only party that talks to buyers, sellers
// and lenders. The file's title company (Stewart Title or another) opens the file, runs the
// search and issues the policy.
//
// Env:
//   CORNERSTONE_FROM_EMAIL    e.g. "Cornerstone Settlement Group <closings@cornerstonesettlementsco.com>"
//                             (the domain must be verified in Resend)
//   CORNERSTONE_NOTIFY_EMAIL  internal inbox for title notices (defaults to the From address)

import { escapeHtml, sendEmail, siteOrigin } from "./email";
import { BORROWER_BUCKET } from "./borrowerPortal";
import { fullAddress, money } from "./titleShared";

export const TITLE_BUCKET = "title-documents";

export function cornerstoneFrom() {
  return process.env.CORNERSTONE_FROM_EMAIL || null;
}
export function cornerstoneAddress() {
  const from = cornerstoneFrom();
  return from ? (from.match(/<([^>]+)>/)?.[1] || from).trim() : null;
}
function notifyInbox() {
  return process.env.CORNERSTONE_NOTIFY_EMAIL || cornerstoneAddress();
}

export async function loadSettings(supabase) {
  const { data } = await supabase.from("title_settings").select("*").eq("id", 1).maybeSingle();
  return { ...(data || {}), sender_email: cornerstoneAddress() };
}

export async function logTitle(supabase, fileId, { type = "note", summary, body = null, by = "system" }) {
  await supabase.from("title_activity").insert({ file_id: fileId, type, summary, body, created_by: by });
}

// Sends from Cornerstone's own address only; never falls back to another brand's sender.
export async function sendCornerstoneEmail({ to, cc, subject, text }) {
  const from = cornerstoneFrom();
  if (!from) throw new Error("Cornerstone sender is not set. Add CORNERSTONE_FROM_EMAIL in Vercel and verify the domain in Resend.");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:620px;white-space:pre-wrap">${escapeHtml(text)}</div>`;
  return sendEmail({ from, to, cc, subject, text, html, replyTo: cornerstoneAddress() });
}

async function nextFileNumber(supabase) {
  const year = new Date().getFullYear();
  const { count } = await supabase.from("title_files").select("id", { count: "exact", head: true }).like("file_number", `CSG-${year}-%`);
  return `CSG-${year}-${String((count || 0) + 1).padStart(4, "0")}`;
}

export async function createTitleFile(supabase, row, { by = "system", parties = [] } = {}) {
  let attempt = 0;
  while (attempt < 3) {
    const file_number = await nextFileNumber(supabase);
    const { data, error } = await supabase.from("title_files").insert({ ...row, file_number: attempt ? `${file_number}-${attempt}` : file_number }).select("*").single();
    if (!error) {
      if (parties.length) await supabase.from("title_parties").insert(parties.map((p) => ({ ...p, file_id: data.id })));
      await logTitle(supabase, data.id, { type: "status", summary: `Title file ${data.file_number} opened${row.deal_id ? " from NVC deal" : ""}`, by });
      return data;
    }
    if (!String(error.message).includes("duplicate")) throw error;
    attempt += 1;
  }
  throw new Error("Could not assign a file number.");
}

// Opens a title file for an NVC deal (once). Lender is the funding partner when one has the full
// file, otherwise New Vine Capital.
export async function openTitleForDeal(supabase, deal, { by = "system" } = {}) {
  if (deal.title_file_id) {
    const { data } = await supabase.from("title_files").select("*").eq("id", deal.title_file_id).maybeSingle();
    if (data) return { file: data, created: false };
  }
  const f = deal.form_data || {};
  // Lender comes from the deal's assignment (set when the deal comes in).
  let partner = null;
  if (deal.assigned_partner_id) {
    const { data } = await supabase.from("lending_partners").select("company, contact_name, email, phone").eq("id", deal.assigned_partner_id).maybeSingle();
    if (data) partner = { partner_id: deal.assigned_partner_id, lending_partners: data };
  }
  const lender = partner?.lending_partners
    ? { lender_name: partner.lending_partners.company, lender_contact: partner.lending_partners.contact_name, lender_email: partner.lending_partners.email, lender_phone: partner.lending_partners.phone }
    : { lender_name: "New Vine Capital", lender_contact: "Michael Conklin", lender_email: process.env.DEAL_NOTIFICATION_EMAIL || "deals@newvinecapital.com", lender_phone: "720-817-4277" };
  const type = deal.product === "transactional" ? "Double Close" : ["refinance", "cash-out"].includes(f.transactionType) ? "Refinance" : "Purchase";
  const parties = [{ role: "Buyer / Borrower", name: deal.company_name ? `${deal.contact_name} (${deal.company_name})` : deal.contact_name, email: deal.contact_email, phone: deal.contact_phone, company: deal.company_name || null }];
  parties.push({ role: "Lender", name: lender.lender_contact || lender.lender_name, email: lender.lender_email, phone: lender.lender_phone, company: lender.lender_name });
  const emdAmount = deal.product === "emd" ? Number(f.emdAmount || deal.loan_amount) || null : null;
  const company = await defaultTitleCompany(supabase).catch(() => null);
  const file = await createTitleFile(supabase, {
    deal_id: deal.id,
    title_company_id: company?.id || null,
    lender_partner_id: partner?.partner_id || null,
    source: "NVC",
    transaction_type: type,
    property_address: deal.property_address, property_city: deal.property_city, property_state: deal.property_state, property_zip: deal.property_zip,
    purchase_price: deal.purchase_price, loan_amount: deal.loan_amount,
    closing_date: deal.closing_date || null,
    emd_amount: emdAmount,
    ...lender,
  }, { by, parties });
  await supabase.from("deal_submissions").update({ title_file_id: file.id }).eq("id", deal.id);
  return { file, created: true };
}

async function contractLinks(supabase, file) {
  const links = [];
  const { data: titleDocs } = await supabase.from("title_documents").select("*").eq("file_id", file.id).in("label", ["Purchase Contract", "Assignment"]);
  for (const d of titleDocs || []) {
    const { data } = await supabase.storage.from(TITLE_BUCKET).createSignedUrl(d.storage_path, 14 * 24 * 3600);
    if (data?.signedUrl) links.push([`${d.label}: ${d.file_name}`, data.signedUrl]);
  }
  if (file.deal_id) {
    const { data: dealDocs } = await supabase.from("borrower_documents").select("*").eq("deal_id", file.deal_id).in("requirement_key", ["purchase-contract", "contract", "assignment", "purchase-or-payoff"]);
    for (const d of dealDocs || []) {
      const { data } = await supabase.storage.from(BORROWER_BUCKET).createSignedUrl(d.storage_path, 14 * 24 * 3600);
      if (data?.signedUrl) links.push([`${d.label}: ${d.file_name}`, data.signedUrl]);
    }
  }
  return links;
}

export async function listTitleCompanies(supabase, { activeOnly = false } = {}) {
  let query = supabase.from("title_companies").select("*").order("is_default", { ascending: false }).order("name");
  if (activeOnly) query = query.eq("active", true);
  const { data } = await query;
  return data || [];
}

export async function defaultTitleCompany(supabase) {
  const companies = await listTitleCompanies(supabase, { activeOnly: true });
  return companies.find((c) => c.is_default) || companies[0] || null;
}

// Emails the file's title company the order. Returns { sent, reason, company }.
export async function orderTitle(supabase, file, { by = "system" } = {}) {
  const settings = await loadSettings(supabase);
  let company = null;
  if (file.title_company_id) {
    const { data } = await supabase.from("title_companies").select("*").eq("id", file.title_company_id).maybeSingle();
    company = data;
  }
  if (!company) company = await defaultTitleCompany(supabase);
  if (!company) return { sent: false, reason: "No title company is set up. Add one in Title Settings." };
  const to = String(company.order_emails || "").split(/[,\s;]+/).filter((e) => /@/.test(e));
  if (!to.length) return { sent: false, reason: `${company.name} has no order email.` };
  if (!cornerstoneFrom()) return { sent: false, reason: "The Cornerstone sender (CORNERSTONE_FROM_EMAIL) is not set." };
  const { data: parties } = await supabase.from("title_parties").select("*").eq("file_id", file.id);
  const byRole = (role) => (parties || []).filter((p) => p.role === role).map((p) => [p.name, p.company && !p.name.includes(p.company) ? p.company : null].filter(Boolean).join(", ")).join("; ") || "TBD";
  const links = await contractLinks(supabase, file);
  const text = [
    company.contact_name ? `Hi ${company.contact_name.split(" ")[0]},` : "Hello,",
    "",
    "Please open a title file for the transaction below. Cornerstone Settlement Group is the settlement agent and transaction coordinator. Please send the commitment and all questions to Cornerstone at this address. Do not contact the buyer, seller or lender directly.",
    "",
    `Cornerstone file: ${file.file_number}`,
    `Transaction: ${file.transaction_type}`,
    `Property: ${fullAddress(file)}${file.property_county ? ` (${file.property_county} County)` : ""}`,
    file.purchase_price ? `Purchase price: ${money(file.purchase_price)}` : null,
    file.loan_amount ? `Loan amount: ${money(file.loan_amount)}` : null,
    `Target closing: ${file.closing_date || "TBD"}`,
    `Buyer / borrower: ${byRole("Buyer / Borrower")}`,
    `Seller: ${byRole("Seller")}`,
    `Lender: ${file.lender_name || byRole("Lender")}`,
    "",
    "Requested: title search, commitment (owner's and lender's policies as applicable), tax certificate, and payoff/lien information.",
    "",
    links.length ? "Contract documents (links expire in 14 days):" : "Contract documents will follow.",
    ...links.map(([n, u]) => `  ${n}: ${u}`),
    "",
    "Thank you,",
    "Cornerstone Settlement Group",
    [settings.cornerstone_phone, cornerstoneAddress()].filter(Boolean).join(" · "),
  ].filter((l) => l !== null).join("\n");
  await sendCornerstoneEmail({ to, subject: `New title order: ${fullAddress(file)} (${file.file_number})`, text });
  const checklist = { ...(file.checklist || {}), order_title: new Date().toISOString() };
  const update = { title_company_id: company.id, stewart_ordered_at: new Date().toISOString(), checklist, updated_at: new Date().toISOString(), ...(file.status === "Opened" ? { status: "Title Ordered" } : {}) };
  const { data } = await supabase.from("title_files").update(update).eq("id", file.id).select("*").single();
  await logTitle(supabase, file.id, { type: "stewart", summary: `Title order emailed to ${company.name} (${to.join(", ")})`, body: text, by });
  return { sent: true, file: data, company };
}

// Internal notice to the Cornerstone inbox.
export async function notifyCornerstone(subject, lines) {
  const to = notifyInbox();
  if (!to || !cornerstoneFrom()) return;
  await sendCornerstoneEmail({ to, subject, text: lines.filter((l) => l !== null && l !== undefined).join("\n") }).catch((e) => console.error("Cornerstone notice failed", e));
}

// Hook for NVC deal approval: open the title file and send the default title company the order.
export async function onDealApproved(supabase, deal, { by }) {
  const { file, created } = await openTitleForDeal(supabase, deal, { by });
  let result = { sent: false, reason: "Title was already ordered." };
  if (!file.stewart_ordered_at) result = await orderTitle(supabase, file, { by });
  const link = `${siteOrigin()}/investor-portal/admin-title/${file.id}`;
  await notifyCornerstone(`[Title] ${created ? "Opened" : "Approved"} ${file.file_number}: ${fullAddress(file)}`, [
    `NVC approved ${deal.contact_name}'s deal. Title file ${file.file_number} ${created ? "was opened" : "is already open"}.`,
    result.sent ? `The title order was emailed to ${result.company.name}.` : `Title order NOT sent: ${result.reason}`,
    "",
    "Next: send the title-opened email to the buyer and seller, add the seller and any agents, and request EMD if applicable.",
    `File: ${link}`,
  ]);
  if (!result.sent) await logTitle(supabase, file.id, { type: "stewart", summary: `Title order not sent: ${result.reason}`, by });
  return { file, created, order: result };
}

export async function loadFile(supabase, id) {
  const [{ data: file }, { data: parties }, { data: activity }, { data: docs }] = await Promise.all([
    supabase.from("title_files").select("*").eq("id", id).maybeSingle(),
    supabase.from("title_parties").select("*").eq("file_id", id).order("created_at"),
    supabase.from("title_activity").select("*").eq("file_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("title_documents").select("*").eq("file_id", id).order("created_at", { ascending: false }),
  ]);
  return file ? { file, parties: parties || [], activity: activity || [], docs: docs || [] } : null;
}


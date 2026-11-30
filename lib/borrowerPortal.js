// Borrower portal helpers (server-side only).

import { dealsInbox, escapeHtml, sendEmail } from "./email";

export const BORROWER_BUCKET = "borrower-documents";
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

// Creates (or finds) the borrower's portal login. New borrowers get an invite link that
// lands on /borrower/set-password. Existing portal users (including investors/admins) keep
// their role; the deal is simply linked to their account.
export async function ensureBorrowerAccount(supabase, { email, name, phone, company }, origin) {
  const normalized = String(email).trim().toLowerCase();
  const { data: existing, error: findError } = await supabase.from("portal_profiles").select("id, role, deactivated").eq("email", normalized).maybeSingle();
  if (findError) throw findError;
  if (existing && !existing.deactivated) return { userId: existing.id, isNew: false, link: `${origin}/borrower/login` };
  if (existing?.deactivated) return { userId: existing.id, isNew: false, link: null };

  const redirectTo = `${origin}/borrower/set-password`;
  let result = await supabase.auth.admin.generateLink({ type: "invite", email: normalized, options: { redirectTo, data: { name } } });
  if (result.error) {
    // Auth user already exists without a portal profile: give them a sign-in link instead.
    result = await supabase.auth.admin.generateLink({ type: "magiclink", email: normalized, options: { redirectTo } });
  }
  if (result.error || !result.data?.user) throw result.error || new Error("Could not create the borrower login.");

  const userId = result.data.user.id;
  const { error: profileError } = await supabase.from("portal_profiles").upsert({
    id: userId,
    email: normalized,
    name: name || normalized,
    phone: phone || null,
    entity_name: company || null,
    role: "Borrower",
    status: "Borrower",
    relationship_source: "Deal submission",
    onboarding_status: "Borrower",
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (profileError) throw profileError;

  return { userId, isNew: true, link: result.data.properties?.action_link || `${origin}/borrower/login` };
}

// The deal, only if it belongs to this user (or the user is an admin).
export async function loadDealForUser(supabase, dealId, user) {
  if (!user || !dealId) return null;
  const { data } = await supabase.from("deal_submissions").select("*").eq("id", dealId).maybeSingle();
  if (!data) return null;
  if (user.role === "Admin" || data.borrower_user_id === user.id) return data;
  return null;
}

export function feePaymentLinks() {
  const ok = (v) => (v && /^https:\/\//.test(v) ? v : null);
  return { valuationReport: ok(process.env.VALUATION_PAYMENT_URL), creditReport: ok(process.env.CREDIT_REPORT_PAYMENT_URL) };
}

export function safeFileName(name) {
  const cleaned = String(name || "file").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return cleaned.slice(-80) || "file";
}

function button(href, label) {
  return `<p style="margin:22px 0"><a href="${escapeHtml(href)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">${escapeHtml(label)}</a></p>`;
}

function wrap(inner) {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px">${inner}<p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p></div>`;
}

export async function emailBorrowerNewMessage(deal, origin) {
  const first = String(deal.contact_name || "").split(" ")[0] || "there";
  await sendEmail({
    to: deal.contact_email,
    subject: "New message about your New Vine Capital request",
    replyTo: dealsInbox(),
    html: wrap(`<p>Hi ${escapeHtml(first)},</p><p>You have a new message from New Vine Capital about your ${escapeHtml(deal.screen_result?.productLabel || "loan")} request.</p>${button(`${origin}/borrower/deals/${deal.id}`, "View Message")}`),
    text: `Hi ${first},\n\nYou have a new message from New Vine Capital about your request. Log in to your borrower portal to read it.\n\nNew Vine Capital | 720-817-4277`,
  });
}

export async function emailBorrowerDocRevision(deal, doc, note, origin) {
  const first = String(deal.contact_name || "").split(" ")[0] || "there";
  await sendEmail({
    to: deal.contact_email,
    subject: `Please re-upload: ${doc.label}`,
    replyTo: dealsInbox(),
    html: wrap(`<p>Hi ${escapeHtml(first)},</p><p>We need an updated copy of <strong>${escapeHtml(doc.label)}</strong> (${escapeHtml(doc.file_name)}).</p>${note ? `<p><em>${escapeHtml(note)}</em></p>` : ""}${button(`${origin}/borrower/deals/${deal.id}`, "Upload Document")}`),
    text: `Hi ${first},\n\nWe need an updated copy of ${doc.label} (${doc.file_name}).${note ? `\n\nNote: ${note}` : ""}\n\nLog in to your borrower portal to upload it.\n\nNew Vine Capital | 720-817-4277`,
  });
}

export async function emailTeam(subject, lines) {
  await sendEmail({ to: dealsInbox(), subject, text: lines.filter((l) => l !== null && l !== undefined).join("\n") });
}

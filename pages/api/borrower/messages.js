import { getPortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { emailTeam, loadDealForUser } from "../../../lib/borrowerPortal";
import { logActivity } from "../../../lib/crm";
import { siteOrigin } from "../../../lib/email";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (!user) return res.status(401).json({ error: "Please log in again." });
  const body = String(req.body?.body || "").trim().slice(0, 4000);
  if (!body) return res.status(400).json({ error: "Type a message first." });

  const supabase = getSupabaseAdmin();
  const deal = await loadDealForUser(supabase, req.body?.dealId, user);
  if (!deal) return res.status(404).json({ error: "Deal not found." });
  const sender = user.role === "Admin" && deal.borrower_user_id !== user.id ? "nvc" : "borrower";

  const { data: message, error } = await supabase.from("borrower_messages").insert({ deal_id: deal.id, sender, sender_name: user.name, body }).select("id, created_at, sender, sender_name, body").single();
  if (error) return res.status(500).json({ error: "Your message did not send. Please try again or call 720-817-4277." });

  try {
    if (deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Portal message from borrower`, body, metadata: { dealSubmissionId: deal.id }, createdBy: "borrower portal" });
    await emailTeam(`[Portal message] ${deal.contact_name}`, [body, "", `Reply in the deal file: ${siteOrigin(req)}/investor-portal/admin-deals/${deal.id}`]);
  } catch (e) {
    console.error("Message notification failed", e);
  }
  return res.status(200).json({ ok: true, message });
}

import { getPortalSession } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { emailBorrowerNewMessage } from "../../../../lib/borrowerPortal";
import { logActivity } from "../../../../lib/crm";
import { siteOrigin } from "../../../../lib/email";

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const body = String(req.body?.body || "").trim().slice(0, 4000);
  if (!body) return res.status(400).json({ error: "Type a message first." });

  const supabase = getSupabaseAdmin();
  const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", String(req.body?.dealId || "")).maybeSingle();
  if (!deal) return res.status(404).json({ error: "Deal not found." });

  const { data: message, error } = await supabase.from("borrower_messages").insert({ deal_id: deal.id, sender: "nvc", sender_name: "New Vine Capital", body }).select("*").single();
  if (error) return res.status(500).json({ error: error.message });

  let note = "Sent.";
  try {
    await emailBorrowerNewMessage(deal, siteOrigin(req));
    note = "Sent. Borrower notified by email.";
  } catch (e) {
    note = `Saved, but the email notice failed: ${e.message}`;
  }
  if (deal.contact_id) {
    try { await logActivity(supabase, { contactId: deal.contact_id, type: "email", summary: "Portal message to borrower", body, metadata: { dealSubmissionId: deal.id }, createdBy: admin.email }); } catch (e) { console.error(e); }
  }
  return res.status(200).json({ ok: true, message, note });
}

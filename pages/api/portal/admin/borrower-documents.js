import { getPortalSession } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { emailBorrowerDocRevision } from "../../../../lib/borrowerPortal";
import { logActivity } from "../../../../lib/crm";
import { siteOrigin } from "../../../../lib/email";

const STATUSES = ["Uploaded", "Accepted", "Needs Revision"];

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });
  const { id, status, note } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });

  const supabase = getSupabaseAdmin();
  const { data: doc, error } = await supabase.from("borrower_documents").update({
    status, review_note: note ? String(note).slice(0, 500) : null, reviewed_by: admin.email, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", id).select("*").single();
  if (error || !doc) return res.status(404).json({ error: "Document not found." });

  const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", doc.deal_id).single();
  let message = `Marked ${status}.`;
  if (status === "Needs Revision" && deal) {
    try {
      await emailBorrowerDocRevision(deal, doc, note, siteOrigin(req));
      message += " Borrower emailed to re-upload.";
    } catch (e) {
      message += ` Email failed: ${e.message}`;
    }
  }
  if (deal?.contact_id) {
    try { await logActivity(supabase, { contactId: deal.contact_id, type: "status_change", summary: `Document ${status.toLowerCase()}: ${doc.label} (${doc.file_name})`, body: note || null, metadata: { dealSubmissionId: deal.id }, createdBy: admin.email }); } catch (e) { console.error(e); }
  }
  return res.status(200).json({ ok: true, document: doc, message });
}

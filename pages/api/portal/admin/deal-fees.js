import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { requestFees, setFeePaid } from "../../../../lib/feeRequests";

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { id, action, valuationType, key, paid } = req.body || {};
  if (!id) return res.status(400).json({ error: "Deal id is required." });
  const supabase = getSupabaseAdmin();
  const { data: deal, error } = await supabase.from("deal_submissions").select("*").eq("id", id).single();
  if (error || !deal) return res.status(404).json({ error: "Deal not found." });

  try {
    if (action === "request") {
      if (deal.fee_status === "Paid") return res.status(400).json({ error: "Fees are already paid for this deal." });
      const { update, missingLinks } = await requestFees(supabase, deal, { valuationType, by: admin.email });
      const { data, error: saveError } = await supabase.from("deal_submissions").update(update).eq("id", id).select("*").single();
      if (saveError) throw saveError;
      await logPortalEvent({ type: "admin_fee_request", userId: admin.id, email: admin.email, resourceType: "deal_submission", resourceId: id });
      const note = missingLinks.length ? ` No payment link is set for: ${missingLinks.join(", ")}. The email says that link will follow separately, so send it yourself.` : "";
      return res.status(200).json({ ok: true, submission: data, message: `Fee request emailed to ${deal.contact_email}.${note}` });
    }

    if (action === "mark") {
      const { submission, allPaid } = await setFeePaid(supabase, deal, { key, paid, by: admin.email });
      return res.status(200).json({ ok: true, submission, message: allPaid ? "All fees paid. Next-step email sent to the deals inbox." : "Saved." });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("Deal fee action failed", err);
    return res.status(500).json({ error: err.message });
  }
}

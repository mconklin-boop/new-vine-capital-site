import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { LEAD_STATUSES } from "../../../../lib/socialLeads";

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();
  if (req.method === "GET") {
    const { data, error } = await supabase.from("social_leads").select("*").order("created_at", { ascending: false }).limit(1000);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ leads: data });
  }
  if (req.method === "PATCH") {
    const { id } = req.body || {};
    const update = { updated_at: new Date().toISOString() };
    if (req.body.status !== undefined) {
      if (!LEAD_STATUSES.includes(req.body.status)) return res.status(400).json({ error: "Invalid status." });
      update.status = req.body.status;
    }
    for (const k of ["admin_notes", "email", "phone"]) if (req.body[k] !== undefined) update[k] = String(req.body[k] || "").trim().slice(0, 4000) || null;
    if (update.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(update.email)) return res.status(400).json({ error: "That email does not look right." });
    const { data, error } = await supabase.from("social_leads").update(update).eq("id", id).select("*").single();
    if (error) return res.status(500).json({ error: error.message });
    await logPortalEvent({ type: "admin_social_lead_update", userId: admin.id, email: admin.email, resourceType: "social_lead", resourceId: id });
    return res.status(200).json({ lead: data });
  }
  return res.status(405).json({ error: "Method not allowed" });
}

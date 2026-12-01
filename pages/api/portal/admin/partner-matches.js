import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { siteOrigin } from "../../../../lib/email";
import { MATCH_STATUSES, assignDealLender, matchPartner, sendFullPackage, sendSummaryToPartner } from "../../../../lib/lendingPartners";

async function loadForDeal(supabase, dealId) {
  const [{ data: deal }, { data: partners }, { data: matches }] = await Promise.all([
    supabase.from("deal_submissions").select("*").eq("id", dealId).single(),
    supabase.from("lending_partners").select("*").eq("active", true).order("company"),
    supabase.from("partner_deal_matches").select("*").eq("deal_id", dealId),
  ]);
  if (!deal) return null;
  const rows = (partners || []).map((p) => ({
    partner: { id: p.id, company: p.company, contact_name: p.contact_name, email: p.email, agreement_on_file: p.agreement_on_file, auto_send: p.auto_send },
    ...matchPartner(p, deal),
    record: (matches || []).find((m) => m.partner_id === p.id) || null,
  }));
  rows.sort((a, b) => Number(Boolean(b.record)) - Number(Boolean(a.record)) || Number(b.match) - Number(a.match));
  return { deal, rows, consent: deal.form_data?.partnerConsent === "yes" };
}

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();

  if (req.method === "GET") {
    const result = await loadForDeal(supabase, String(req.query.dealId || ""));
    if (!result) return res.status(404).json({ error: "Deal not found." });
    return res.status(200).json({ rows: result.rows, consent: result.consent, assigned: result.deal.assigned_partner_id || (result.deal.funding_source === "NVC" ? "nvc" : "") });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { action, dealId, partnerId, matchId, status } = req.body || {};
  try {
    let message = "";
    if (action === "assign") {
      const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", dealId).single();
      if (!deal) return res.status(404).json({ error: "Deal not found." });
      const { message: note } = await assignDealLender(supabase, deal, req.body.choice || "", { origin: siteOrigin(req), by: admin.email });
      message = note;
    } else if (action === "send") {
      const [{ data: deal }, { data: partner }] = await Promise.all([
        supabase.from("deal_submissions").select("*").eq("id", dealId).single(),
        supabase.from("lending_partners").select("*").eq("id", partnerId).single(),
      ]);
      if (!deal || !partner) return res.status(404).json({ error: "Deal or partner not found." });
      const { error } = await sendSummaryToPartner(supabase, partner, deal, { origin: siteOrigin(req), by: admin.email });
      message = error ? `Email to ${partner.company} failed: ${error}` : `Summary sent to ${partner.company}.`;
    } else if (action === "package") {
      await sendFullPackage(supabase, matchId, { by: admin.email });
      message = "Full file sent.";
    } else if (action === "status") {
      if (!MATCH_STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });
      await supabase.from("partner_deal_matches").update({ status, updated_at: new Date().toISOString() }).eq("id", matchId);
      message = "Saved.";
    } else return res.status(400).json({ error: "Unknown action." });

    await logPortalEvent({ type: `admin_partner_${action}`, userId: admin.id, email: admin.email, resourceType: "deal_submission", resourceId: dealId || matchId });
    const result = await loadForDeal(supabase, dealId);
    return res.status(200).json({ message, rows: result?.rows || [], consent: result?.consent, assigned: result?.deal?.assigned_partner_id || (result?.deal?.funding_source === "NVC" ? "nvc" : "") });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}


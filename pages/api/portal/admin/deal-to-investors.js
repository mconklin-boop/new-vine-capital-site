import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { investorDraftFromDeal } from "../../../../lib/dealToInvestors";
import { alertNewOpportunity, recipientsForDeal } from "../../../../lib/investorAlerts";
import { logActivity } from "../../../../lib/crm";

const slug = (v) => String(v || "deal").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
const amount = (v) => {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();
  const dealId = String(req.query.dealId || req.body?.dealId || "");
  const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", dealId).maybeSingle();
  if (!deal) return res.status(404).json({ error: "Deal not found." });

  if (req.method === "GET") {
    const { data: investors } = await supabase.from("portal_profiles").select("id, name, email, entity_name, role, deactivated").eq("role", "Approved Investor").order("name");
    let existing = null;
    if (deal.investor_deal_id) {
      const { data } = await supabase.from("investor_deals").select("id, name, status").eq("id", deal.investor_deal_id).maybeSingle();
      existing = data;
    }
    return res.status(200).json({ draft: investorDraftFromDeal(deal), investors: (investors || []).filter((i) => !i.deactivated), existing });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const b = req.body || {};
  try {
    if (b.action === "renotify") {
      if (!deal.investor_deal_id) return res.status(400).json({ error: "No investor opportunity yet." });
      const { data: inv } = await supabase.from("investor_deals").select("*").eq("id", deal.investor_deal_id).single();
      const alerts = await alertNewOpportunity(supabase, inv);
      return res.status(200).json({ message: `Emailed ${alerts.sent.length} investor${alerts.sent.length === 1 ? "" : "s"}${alerts.failed.length ? `; failed: ${alerts.failed.join(", ")}` : ""}.` });
    }

    if (deal.investor_deal_id) return res.status(400).json({ error: "This deal already has an investor opportunity. Edit it in Investment Admin." });
    const draft = investorDraftFromDeal(deal);
    const name = String(b.name || draft.name).slice(0, 160);
    if (!b.target_return) return res.status(400).json({ error: "Target return is required (e.g. 12% annual, paid monthly)." });
    if (b.assignment === "specific" && !(b.profile_ids || []).length) return res.status(400).json({ error: "Pick at least one investor, or choose All approved investors." });

    const row = {
      id: `${slug(name)}-${deal.id.slice(0, 6)}`,
      name,
      location: draft.location,
      investment_type: b.investment_type || draft.investment_type,
      target_return: String(b.target_return).slice(0, 120),
      minimum_investment: amount(b.minimum_investment),
      total_raise: amount(b.total_raise || draft.total_raise),
      amount_funded: 0,
      status: "Open",
      term: String(b.term || draft.term || "").slice(0, 120) || null,
      ltv: draft.ltv || null,
      summary: String(b.summary || draft.summary).slice(0, 4000),
      timeline: draft.timeline,
      capital_stack: draft.capital_stack,
      sources_uses: draft.sources_uses,
      updated_at: new Date().toISOString(),
    };
    const { data: inv, error } = await supabase.from("investor_deals").insert(row).select("*").single();
    if (error) throw error;

    const assignments = b.assignment === "specific"
      ? b.profile_ids.map((profile_id) => ({ deal_id: inv.id, profile_id, role: null }))
      : [{ deal_id: inv.id, profile_id: null, role: "Approved Investor" }];
    const { error: assignError } = await supabase.from("investor_deal_assignments").insert(assignments);
    if (assignError) throw assignError;

    const { error: linkError } = await supabase.from("deal_submissions").update({ investor_deal_id: inv.id, updated_at: new Date().toISOString() }).eq("id", deal.id);

    let alertText = "Investors not emailed.";
    if (b.notify !== false) {
      const recipients = await recipientsForDeal(supabase, inv.id);
      const alerts = await alertNewOpportunity(supabase, inv, { recipients });
      alertText = `Emailed ${alerts.sent.length} investor${alerts.sent.length === 1 ? "" : "s"}${alerts.failed.length ? `; failed: ${alerts.failed.join(", ")}` : ""}.`;
    }
    if (deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Posted to investor deal room as "${inv.name}"`, metadata: { dealSubmissionId: deal.id, investorDealId: inv.id }, createdBy: admin.email }).catch(() => {});
    await logPortalEvent({ type: "admin_deal_to_investors", userId: admin.id, email: admin.email, resourceType: "investor_deal", metadata: { id: inv.id, dealSubmissionId: deal.id } });
    return res.status(200).json({
      message: `Opportunity created. ${alertText}${linkError ? " (Run supabase/investor_notes.sql so the deal stays linked to it.)" : ""}`,
      existing: { id: inv.id, name: inv.name, status: inv.status },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

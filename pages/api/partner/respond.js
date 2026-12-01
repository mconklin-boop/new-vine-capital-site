// Public: a lending partner answers Interested / Pass on a deal summary using its private token.
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { emailTeam } from "../../../lib/borrowerPortal";
import { logActivity } from "../../../lib/crm";
import { siteOrigin } from "../../../lib/email";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { token, answer, note } = req.body || {};
  if (!token || !["Interested", "Passed"].includes(answer)) return res.status(400).json({ error: "Invalid request." });
  const supabase = getSupabaseAdmin();
  const { data: match } = await supabase.from("partner_deal_matches").select("*, lending_partners(company, contact_name, email), deal_submissions(id, contact_id, contact_name, product, loan_amount, property_city, property_state, screen_result)").eq("token", String(token)).maybeSingle();
  if (!match) return res.status(404).json({ error: "This link is no longer valid." });
  if (["Package Sent", "Funded"].includes(match.status)) return res.status(200).json({ ok: true, status: match.status });

  const cleanNote = String(note || "").trim().slice(0, 1000) || null;
  await supabase.from("partner_deal_matches").update({ status: answer, responded_at: new Date().toISOString(), response_note: cleanNote, updated_at: new Date().toISOString() }).eq("id", match.id);
  const partner = match.lending_partners;
  const deal = match.deal_submissions;
  const product = deal.screen_result?.productLabel || deal.product;
  try {
    await emailTeam(`[Partner ${answer}] ${partner.company}: ${deal.contact_name} ${product}`, [
      `${partner.company}${partner.contact_name ? ` (${partner.contact_name})` : ""} ${answer === "Interested" ? "is INTERESTED in" : "passed on"} ${deal.contact_name}'s ${product} deal${deal.property_state ? ` in ${[deal.property_city, deal.property_state].filter(Boolean).join(", ")}` : ""}.`,
      cleanNote ? `Note: ${cleanNote}` : null,
      "",
      answer === "Interested" ? `Send them the full file from the deal: ${siteOrigin(req)}/investor-portal/admin-deals/${deal.id}` : null,
    ]);
  } catch (e) {
    console.error("Partner response email failed", e);
  }
  if (deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Lending partner ${partner.company}: ${answer}${cleanNote ? ` (${cleanNote})` : ""}`, metadata: { dealSubmissionId: deal.id }, createdBy: partner.email }).catch(() => {});
  return res.status(200).json({ ok: true, status: answer });
}

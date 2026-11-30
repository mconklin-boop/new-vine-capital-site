import { getPortalSession } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { ensureBorrowerAccount } from "../../../../lib/borrowerPortal";
import { escapeHtml, sendEmail, siteOrigin } from "../../../../lib/email";

// Creates the borrower login if missing and (re)sends the portal email.
export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const supabase = getSupabaseAdmin();
  const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", String(req.body?.dealId || "")).maybeSingle();
  if (!deal) return res.status(404).json({ error: "Deal not found." });
  const origin = siteOrigin(req);

  try {
    let portal = await ensureBorrowerAccount(supabase, { email: deal.contact_email, name: deal.contact_name, phone: deal.contact_phone, company: deal.company_name }, origin);
    if (!portal.link) return res.status(400).json({ error: "This portal account is deactivated." });
    // Existing borrower who never set a password: send a fresh set-password link.
    if (!portal.isNew) {
      const { data: authUser } = await supabase.auth.admin.getUserById(portal.userId);
      if (authUser?.user && !authUser.user.last_sign_in_at) {
        const { data } = await supabase.auth.admin.generateLink({ type: "recovery", email: deal.contact_email, options: { redirectTo: `${origin}/borrower/set-password` } });
        if (data?.properties?.action_link) portal = { ...portal, isNew: true, link: data.properties.action_link };
      }
    }
    const label = portal.isNew ? "Set Up Your Borrower Portal" : "Open Your Borrower Portal";
    await sendEmail({
      to: deal.contact_email,
      subject: "Your New Vine Capital borrower portal",
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px"><p>Hi ${escapeHtml(String(deal.contact_name || "").split(" ")[0] || "there")},</p><p>Use your borrower portal to track your ${escapeHtml(deal.screen_result?.productLabel || "loan")} request, upload documents, see any fees and message our team.</p><p style="margin:22px 0"><a href="${escapeHtml(portal.link)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">${label}</a></p><p>New Vine Capital<br>deals@newvinecapital.com | 720-817-4277</p></div>`,
      text: `Use the "${label}" button in this email to access your New Vine Capital borrower portal.`,
    });
    const { data: saved } = await supabase.from("deal_submissions").update({ borrower_user_id: portal.userId, portal_invited_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", deal.id).select("*").single();
    return res.status(200).json({ ok: true, submission: saved, message: `Portal email sent to ${deal.contact_email}.` });
  } catch (error) {
    console.error("Borrower invite failed", error);
    return res.status(500).json({ error: error.message });
  }
}

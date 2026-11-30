import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { escapeHtml, sendEmail, siteOrigin } from "../../../lib/email";

// Self-service password reset for borrower accounts only. Always answers OK so the
// response never reveals whether an email has an account.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(200).json({ ok: true });

  try {
    const supabase = getSupabaseAdmin();
    const { data: profile } = await supabase.from("portal_profiles").select("id, name, role, deactivated").eq("email", email).maybeSingle();
    if (profile && profile.role === "Borrower" && !profile.deactivated) {
      const { data, error } = await supabase.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: `${siteOrigin(req)}/borrower/set-password` } });
      if (error) throw error;
      const link = data.properties.action_link;
      await sendEmail({
        to: email,
        subject: "Reset your New Vine Capital borrower portal password",
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px"><p>Hi ${escapeHtml(String(profile.name || "").split(" ")[0] || "there")},</p><p>Use the button below to set a new password for your borrower portal. The link expires soon and can be used once.</p><p style="margin:22px 0"><a href="${escapeHtml(link)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">Reset Password</a></p><p>If you did not ask for this, you can ignore this email.</p><p>New Vine Capital | 720-817-4277</p></div>`,
        text: "Use the Reset Password button in this email to set a new password for your New Vine Capital borrower portal. If you did not ask for this, ignore this email.",
      });
    }
  } catch (error) {
    console.error("Borrower password reset failed", error);
  }
  return res.status(200).json({ ok: true });
}

import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { requestFees, sendAppraisalInvoice, setFeePaid } from "../../../../lib/feeRequests";
import { syncInvoicePayments, truePointInvoicingEnabled } from "../../../../lib/truePointInvoices";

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
      const { update, missingLinks, invoiceError, emailError, needsAppraisalPrice } = await requestFees(supabase, deal, { valuationType, by: admin.email });
      const { data, error: saveError } = await supabase.from("deal_submissions").update(update).eq("id", id).select("*").single();
      if (saveError) throw saveError;
      await logPortalEvent({ type: "admin_fee_request", userId: admin.id, email: admin.email, resourceType: "deal_submission", resourceId: id });
      const invoice = (update.fee_items || []).find((i) => i.key === "valuationReport" && i.invoiceId);
      const parts = [
        emailError ? `Fee request saved, but the email failed (${emailError}). Click Resend Fee Email.` : `Fee request emailed to ${deal.contact_email}.`,
        invoice ? "True Point invoice created and emailed to the borrower by Stripe." : null,
        invoiceError ? `True Point invoice could not be created (${invoiceError}). Send the valuation invoice from True Point's Stripe manually.` : null,
        !invoice && !invoiceError && (update.fee_items || []).some((i) => i.key === "valuationReport" && !i.paid) ? "True Point invoicing is not connected yet: send the valuation invoice from True Point's Stripe manually." : null,
        missingLinks.length ? `No payment link for: ${missingLinks.join(", ")}. Send that one yourself.` : null,
        needsAppraisalPrice ? "Next: enter the marked-up appraisal price below and click Send Appraisal Invoice." : null,
      ];
      return res.status(200).json({ ok: true, submission: data, message: parts.filter(Boolean).join(" ") });
    }

    if (action === "appraisal-invoice") {
      const submission = await sendAppraisalInvoice(supabase, deal, { amount: req.body.amount, by: admin.email });
      await logPortalEvent({ type: "admin_appraisal_invoice", userId: admin.id, email: admin.email, resourceType: "deal_submission", resourceId: id });
      return res.status(200).json({ ok: true, submission, message: "Appraisal invoice created in True Point's Stripe and emailed to the borrower." });
    }

    if (action === "mark") {
      const { submission, allPaid } = await setFeePaid(supabase, deal, { key, paid, by: admin.email });
      return res.status(200).json({ ok: true, submission, message: allPaid ? "All fees paid. Next-step email sent to the deals inbox." : "Saved." });
    }

    if (action === "sync") {
      if (!truePointInvoicingEnabled()) return res.status(200).json({ ok: true, submission: deal, message: "True Point invoicing is not connected." });
      const updated = await syncInvoicePayments(supabase, deal, setFeePaid);
      const paidNow = (updated.fee_items || []).filter((i) => i.paid).length > (deal.fee_items || []).filter((i) => i.paid).length;
      return res.status(200).json({ ok: true, submission: updated, message: paidNow ? "Payment found and marked paid." : "No new payments yet." });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("Deal fee action failed", err);
    return res.status(500).json({ error: err.message });
  }
}

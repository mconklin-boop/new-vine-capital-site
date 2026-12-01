import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { screenDeal } from "../../../../lib/underwriting";
import { logActivity } from "../../../../lib/crm";
import { onDealApproved } from "../../../../lib/titleFiles";
import { emailTeam, emailBorrowerStageChange } from "../../../../lib/borrowerPortal";
import { siteOrigin } from "../../../../lib/email";

const PIPELINE_STATUSES = ["New", "Contacted", "Terms Sent", "Fees Requested", "Fees Paid", "In Underwriting", "Approved", "Closed", "Declined", "Dead"];

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });

  const { id, status, adminNotes, rescreen, notifyBorrower = true } = req.body || {};
  if (!id) return res.status(400).json({ error: "Submission id is required." });

  const supabase = getSupabaseAdmin();
  const update = { updated_at: new Date().toISOString() };
  if (status !== undefined) {
    if (!PIPELINE_STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });
    update.status = status;
  }
  if (adminNotes !== undefined) update.admin_notes = String(adminNotes).slice(0, 5000);

  if (rescreen) {
    const { data: row, error } = await supabase.from("deal_submissions").select("form_data").eq("id", id).single();
    if (error) return res.status(404).json({ error: "Submission not found." });
    const screen = screenDeal(row.form_data || {});
    update.screen_result = screen;
    update.screen_decision = screen.decision;
    update.screen_score = screen.score;
  }

  const { data: before } = await supabase.from("deal_submissions").select("status").eq("id", id).single();
  const { data, error } = await supabase.from("deal_submissions").update(update).eq("id", id).select("*").single();
  if (error) return res.status(500).json({ error: error.message });

  // Closing reminder: fees collected at closing go on the settlement statement.
  const closingFees = (data.fee_items || []).filter((i) => i.atClosing);
  const unpaidBeforeClosing = (data.fee_items || []).filter((i) => i.dueBeforeClosing && !i.paid);
  if (update.status === "Approved" && before?.status !== "Approved" && (closingFees.length || unpaidBeforeClosing.length)) {
    const list = closingFees.map((i) => `${i.label} $${i.amount}`).join(", ");
    try {
      await emailTeam(`[Closing] ${unpaidBeforeClosing.length ? "UNPAID fee + " : ""}settlement items: ${data.contact_name}`, [
        `${data.contact_name}'s ${data.screen_result?.productLabel || data.product} deal is approved.`,
        data.property_address ? `Property: ${[data.property_address, data.property_city, data.property_state].filter(Boolean).join(", ")}` : null,
        "",
        unpaidBeforeClosing.length ? `NOT PAID YET (must be paid before closing): ${unpaidBeforeClosing.map((i) => `${i.label} $${i.amount}`).join(", ")}. Do not close until it is collected and marked paid.` : null,
        list ? `Add to the Cornerstone settlement statement: ${list}.` : null,
      ]);
      if (data.contact_id) await logActivity(supabase, { contactId: data.contact_id, type: "note", summary: `Closing reminder: add ${list} to settlement statement`, metadata: { dealSubmissionId: id }, createdBy: "system" });
    } catch (reminderError) {
      console.error("Closing reminder failed", reminderError);
    }
  }

  // Cornerstone: approval opens the title file and emails the title company the order.
  let titleMessage = null;
  if (update.status === "Approved" && before?.status !== "Approved") {
    try {
      const { file, order } = await onDealApproved(supabase, data, { by: admin.email || "admin" });
      titleMessage = `Title file ${file.file_number} ${order.sent ? `opened and ordered from ${order.company.name}.` : `opened; title order not sent (${order.reason})`}`;
    } catch (titleError) {
      console.error("Title open failed", titleError);
      titleMessage = `Title file not opened: ${titleError.message}`;
    }
  }

  // Guard: fees due before closing must be marked paid first.
  let closingWarning = null;
  if (update.status === "Closed" && unpaidBeforeClosing.length) closingWarning = `Warning: ${unpaidBeforeClosing.map((i) => i.label).join(", ")} is not marked paid.`;

  if (data.contact_id && update.status && before?.status !== update.status) {
    try {
      await logActivity(supabase, { contactId: data.contact_id, type: "status_change", summary: `Deal status: ${before?.status || "New"} → ${update.status} (${data.screen_result?.productLabel || data.product})`, metadata: { dealSubmissionId: id }, createdBy: admin.email || "admin" });
    } catch (activityError) {
      console.error("Deal status activity log failed", activityError);
    }
  }

  let borrowerEmail = null;
  if (update.status && before?.status !== update.status && notifyBorrower) {
    try {
      const result = await emailBorrowerStageChange(data, update.status, siteOrigin(req));
      if (result.sent) {
        borrowerEmail = result.subject;
        if (data.contact_id) await logActivity(supabase, { contactId: data.contact_id, type: "email", summary: `Borrower emailed: ${result.subject}`, metadata: { dealSubmissionId: id }, createdBy: "system" });
      }
    } catch (emailError) {
      console.error("Borrower stage email failed", emailError);
      borrowerEmail = "failed";
    }
  }

  await logPortalEvent({ type: "admin_deal_submission_update", userId: admin.id, email: admin.email, resourceType: "deal_submission", resourceId: id, metadata: { status, rescreen: Boolean(rescreen) } });
  return res.status(200).json({ ok: true, submission: data, borrowerEmail, closingWarning, titleMessage });
}

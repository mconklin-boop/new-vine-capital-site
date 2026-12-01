import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { safeFileName } from "../../../../lib/borrowerPortal";
import { loadFile, loadSettings, logTitle, openTitleForDeal, orderTitleFromStewart, sendCornerstoneEmail, TITLE_BUCKET } from "../../../../lib/titleFiles";
import { PARTY_ROLES, TITLE_DOC_LABELS } from "../../../../lib/titleShared";

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const supabase = getSupabaseAdmin();
  const b = req.body || {};
  const by = admin.email;

  try {
    if (b.action === "settings") {
      const row = { updated_at: new Date().toISOString() };
      for (const k of ["stewart_order_emails", "stewart_contact_name", "cornerstone_phone", "escrow_instructions"]) if (b[k] !== undefined) row[k] = String(b[k] || "").trim().slice(0, 4000) || null;
      const { error } = await supabase.from("title_settings").upsert({ id: 1, ...row });
      if (error) throw error;
      await logPortalEvent({ type: "admin_title_settings", userId: admin.id, email: by, resourceType: "title_settings" });
      return res.status(200).json({ message: "Settings saved.", settings: await loadSettings(supabase) });
    }

    if (b.action === "open-from-deal") {
      const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", b.dealId).maybeSingle();
      if (!deal) return res.status(404).json({ error: "Deal not found." });
      const { file, created } = await openTitleForDeal(supabase, deal, { by });
      return res.status(200).json({ message: created ? `Title file ${file.file_number} opened.` : `Title file ${file.file_number} already exists.`, file });
    }

    const current = await loadFile(supabase, b.fileId);
    if (!current) return res.status(404).json({ error: "Title file not found." });
    const { file } = current;
    let message = "Saved.";
    let extra = {};

    if (b.action === "order-stewart") {
      const result = await orderTitleFromStewart(supabase, file, { by });
      if (!result.sent) return res.status(400).json({ error: result.reason });
      message = "Title order emailed to Stewart.";
    } else if (b.action === "send-email") {
      const to = (b.to || []).map((e) => String(e).trim()).filter(isEmail);
      const cc = (b.cc || []).map((e) => String(e).trim()).filter(isEmail);
      if (!to.length) return res.status(400).json({ error: "Pick at least one recipient with an email." });
      if (!b.subject || !b.body) return res.status(400).json({ error: "Subject and message are required." });
      if (/routing|account\s*(number|#)|aba\b|swift/i.test(b.body)) return res.status(400).json({ error: "This message looks like it contains wire or bank instructions. Never email wire instructions; give them by phone or through the borrower portal." });
      await sendCornerstoneEmail({ to, cc, subject: String(b.subject).slice(0, 300), text: String(b.body).slice(0, 20000) });
      await logTitle(supabase, file.id, { type: "email", summary: `Emailed ${to.join(", ")}: ${b.subject}`, body: b.body, by });
      const now = new Date().toISOString();
      if (b.template === "emd" && !file.emd_requested_at) await supabase.from("title_files").update({ emd_requested_at: now }).eq("id", file.id);
      if (b.template === "lender_update" && file.checklist?.commitment && !file.checklist?.commitment_sent && b.markCommitmentSent) await supabase.from("title_files").update({ checklist: { ...file.checklist, commitment_sent: now } }).eq("id", file.id);
      message = `Email sent to ${to.join(", ")}.`;
    } else if (b.action === "add-party") {
      if (!b.name || !PARTY_ROLES.includes(b.role)) return res.status(400).json({ error: "Name and role are required." });
      if (b.email && !isEmail(b.email)) return res.status(400).json({ error: "That email does not look right." });
      await supabase.from("title_parties").insert({ file_id: file.id, role: b.role, name: String(b.name).slice(0, 200), email: b.email ? String(b.email).trim().toLowerCase() : null, phone: b.phone || null, company: b.company || null });
      await logTitle(supabase, file.id, { summary: `Added ${b.role}: ${b.name}`, by });
      if (b.role === "Lender" && !file.lender_email && b.email) await supabase.from("title_files").update({ lender_name: b.company || b.name, lender_contact: b.name, lender_email: b.email, lender_phone: b.phone || null }).eq("id", file.id);
      message = "Party added.";
    } else if (b.action === "remove-party") {
      const party = current.parties.find((p) => p.id === b.partyId);
      if (party) { await supabase.from("title_parties").delete().eq("id", party.id); await logTitle(supabase, file.id, { summary: `Removed ${party.role}: ${party.name}`, by }); }
      message = "Party removed.";
    } else if (b.action === "note") {
      if (!String(b.note || "").trim()) return res.status(400).json({ error: "Write a note first." });
      await logTitle(supabase, file.id, { summary: String(b.note).slice(0, 2000), by });
      message = "Note added.";
    } else if (b.action === "emd-received") {
      const amount = Number(String(b.amount ?? file.emd_amount ?? "").replace(/[$,\s]/g, ""));
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "Enter the amount received." });
      const at = b.date ? new Date(`${b.date}T12:00:00`).toISOString() : new Date().toISOString();
      await supabase.from("title_files").update({ emd_received_amount: amount, emd_received_at: at, checklist: { ...(file.checklist || {}), emd: at }, updated_at: new Date().toISOString() }).eq("id", file.id);
      await logTitle(supabase, file.id, { type: "emd", summary: `EMD received: $${amount.toLocaleString("en-US")}`, by });
      message = "EMD marked received. Send the 'Earnest money received' email to confirm with the buyer.";
    } else if (b.action === "upload-url") {
      if (!TITLE_DOC_LABELS.includes(b.label)) return res.status(400).json({ error: "Pick a document type." });
      const path = `files/${file.id}/${Date.now()}-${safeFileName(b.fileName)}`;
      const { data, error } = await supabase.storage.from(TITLE_BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return res.status(200).json({ path: data.path, token: data.token });
    } else if (b.action === "record-doc") {
      if (!TITLE_DOC_LABELS.includes(b.label) || !String(b.path || "").startsWith(`files/${file.id}/`)) return res.status(400).json({ error: "Invalid document." });
      await supabase.from("title_documents").insert({ file_id: file.id, label: b.label, file_name: String(b.fileName).slice(0, 200), storage_path: b.path, uploaded_by: by });
      await logTitle(supabase, file.id, { type: "document", summary: `Uploaded ${b.label}: ${b.fileName}`, by });
      if (b.label === "Title Commitment" && !file.checklist?.commitment) {
        const now = new Date().toISOString();
        await supabase.from("title_files").update({ commitment_received_at: now, checklist: { ...(file.checklist || {}), commitment: now }, ...(["Opened", "Title Ordered"].includes(file.status) ? { status: "Commitment Received" } : {}) }).eq("id", file.id);
      }
      message = "Document uploaded.";
    } else if (b.action === "doc-url") {
      const doc = current.docs.find((d) => d.id === b.docId);
      if (!doc) return res.status(404).json({ error: "Document not found." });
      const { data, error } = await supabase.storage.from(TITLE_BUCKET).createSignedUrl(doc.storage_path, 300);
      if (error) throw error;
      return res.status(200).json({ url: data.signedUrl });
    } else return res.status(400).json({ error: "Unknown action." });

    await logPortalEvent({ type: `admin_title_${b.action}`, userId: admin.id, email: by, resourceType: "title_file", resourceId: file.id });
    return res.status(200).json({ message, ...(await loadFile(supabase, file.id)), ...extra });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

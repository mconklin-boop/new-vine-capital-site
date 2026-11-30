import { getPortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { BORROWER_BUCKET, emailTeam, loadDealForUser } from "../../../lib/borrowerPortal";
import { checklistFor, OTHER_DOC } from "../../../lib/borrowerDocs";
import { logActivity } from "../../../lib/crm";
import { siteOrigin } from "../../../lib/email";

// Records a file the borrower just uploaded with a signed URL.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (!user) return res.status(401).json({ error: "Please log in again." });

  const { dealId, requirementKey, path, fileName, size } = req.body || {};
  const supabase = getSupabaseAdmin();
  const deal = await loadDealForUser(supabase, dealId, user);
  if (!deal) return res.status(404).json({ error: "Deal not found." });
  if (!String(path || "").startsWith(`deals/${deal.id}/${requirementKey}/`)) return res.status(400).json({ error: "Upload did not match this deal." });

  // Confirm the object really landed in storage before recording it.
  const folder = path.slice(0, path.lastIndexOf("/"));
  const name = path.slice(path.lastIndexOf("/") + 1);
  const { data: found } = await supabase.storage.from(BORROWER_BUCKET).list(folder, { search: name, limit: 1 });
  if (!found?.length) return res.status(400).json({ error: "We could not find the uploaded file. Please try again." });

  const requirement = [...checklistFor(deal.product, deal.form_data || {}), OTHER_DOC].find((r) => r.key === requirementKey);
  const label = requirement?.label || "Other documents";
  const { data: doc, error } = await supabase.from("borrower_documents").insert({
    deal_id: deal.id,
    requirement_key: requirementKey,
    label,
    file_name: String(fileName || name).slice(0, 200),
    file_size: Number(size) || found[0].metadata?.size || null,
    storage_path: path,
    uploaded_by: user.id,
  }).select("id, created_at, requirement_key, label, file_name, file_size, status, review_note").single();
  if (error) return res.status(500).json({ error: "The upload could not be saved." });

  try {
    if (deal.contact_id) await logActivity(supabase, { contactId: deal.contact_id, type: "note", summary: `Borrower uploaded: ${label} (${doc.file_name})`, metadata: { dealSubmissionId: deal.id, documentId: doc.id }, createdBy: "borrower portal" });
    await emailTeam(`[Doc uploaded] ${deal.contact_name}: ${label}`, [
      `${deal.contact_name} uploaded ${doc.file_name} (${label}).`,
      `Deal: ${deal.screen_result?.productLabel || deal.product}${deal.property_address ? `, ${deal.property_address}` : ""}`,
      "",
      `Review it in the deal file: ${siteOrigin(req)}/investor-portal/admin-deals/${deal.id}`,
    ]);
  } catch (e) {
    console.error("Upload notification failed", e);
  }
  return res.status(200).json({ ok: true, document: doc });
}

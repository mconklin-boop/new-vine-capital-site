import { getPortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { BORROWER_BUCKET, loadDealForUser, MAX_UPLOAD_BYTES, safeFileName } from "../../../lib/borrowerPortal";

// Issues a one-time signed upload URL for a file on a deal the user owns.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (!user) return res.status(401).json({ error: "Please log in again." });

  const { dealId, requirementKey, fileName, size } = req.body || {};
  if (!/^[a-z0-9-]{2,40}$/.test(String(requirementKey || ""))) return res.status(400).json({ error: "Invalid document type." });
  if (Number(size) > MAX_UPLOAD_BYTES) return res.status(400).json({ error: "Files must be 25 MB or smaller." });

  const supabase = getSupabaseAdmin();
  const deal = await loadDealForUser(supabase, dealId, user);
  if (!deal) return res.status(404).json({ error: "Deal not found." });

  const path = `deals/${deal.id}/${requirementKey}/${Date.now()}-${safeFileName(fileName)}`;
  const { data, error } = await supabase.storage.from(BORROWER_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Signed upload URL failed", error);
    return res.status(500).json({ error: "Uploads are unavailable right now. Please email the file to deals@newvinecapital.com." });
  }
  return res.status(200).json({ path: data.path, token: data.token });
}

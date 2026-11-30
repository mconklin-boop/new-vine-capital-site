import { getPortalSession } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { BORROWER_BUCKET, loadDealForUser } from "../../../../lib/borrowerPortal";

// Short-lived download link for the deal's borrower or an admin.
export default async function handler(req, res) {
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (!user) return res.status(401).send("Please log in.");
  const supabase = getSupabaseAdmin();
  const { data: doc } = await supabase.from("borrower_documents").select("id, deal_id, storage_path, file_name").eq("id", String(req.query.id)).maybeSingle();
  if (!doc) return res.status(404).send("Not found.");
  const deal = await loadDealForUser(supabase, doc.deal_id, user);
  if (!deal) return res.status(404).send("Not found.");
  const { data, error } = await supabase.storage.from(BORROWER_BUCKET).createSignedUrl(doc.storage_path, 120, { download: doc.file_name });
  if (error || !data?.signedUrl) return res.status(500).send("File unavailable.");
  res.writeHead(302, { Location: data.signedUrl, "Cache-Control": "no-store" });
  res.end();
}

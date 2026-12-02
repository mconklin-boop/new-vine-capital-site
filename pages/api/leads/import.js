// Imports social leads from the Google Sheet. Called by the sheet's Apps Script (shared secret
// in the x-sync-secret header) or by an admin session. Data entry only: no emails, no deal flow.
import crypto from "crypto";
import { getPortalSession, logPortalEvent } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { importLeads, SHEET_COLUMNS } from "../../../lib/socialLeads";

export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };

function secretOk(req) {
  const expected = process.env.LEADS_SYNC_SECRET || "";
  const given = String(req.headers["x-sync-secret"] || "");
  if (expected.length < 32 || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  let by = "sheet-sync";
  if (!secretOk(req)) {
    const admin = await getPortalSession(req, res);
    if (!admin || admin.role !== "Admin") return res.status(401).json({ error: "Unauthorized" });
    by = admin.email;
  }
  const input = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 500) : null;
  if (!input) return res.status(400).json({ error: "Send { rows: [...] }" });
  // Rows may arrive as objects or as A-P arrays with a sheetRow.
  const rows = input.map((r) => (Array.isArray(r.values) ? { ...Object.fromEntries(SHEET_COLUMNS.map((k, i) => [k, r.values[i]])), sheetRow: r.sheetRow } : r));
  const results = await importLeads(getSupabaseAdmin(), rows);
  const summary = { added: results.filter((r) => r.result === "added").length, duplicate: results.filter((r) => r.result === "duplicate").length, skipped: results.filter((r) => r.result === "skipped").length, errors: results.filter((r) => r.result === "error").length };
  await logPortalEvent({ type: "social_leads_import", email: by, resourceType: "social_leads", metadata: summary }).catch(() => {});
  return res.status(200).json({ ok: true, summary, results });
}

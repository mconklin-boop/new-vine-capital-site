// Public: checks a secure wire link and, with the phone code, returns the escrow instructions.
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { openWireLink } from "../../../lib/titleWire";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { token, code } = req.body || {};
  if (!token || String(token).length > 100) return res.status(400).json({ error: "This link is not valid." });
  const result = await openWireLink(getSupabaseAdmin(), String(token), code === undefined ? undefined : String(code).replace(/\D/g, ""));
  if (!result.ok) return res.status(400).json({ error: result.error });
  return res.status(200).json(result);
}

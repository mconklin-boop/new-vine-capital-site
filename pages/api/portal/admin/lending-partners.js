import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { PARTNER_PRODUCTS, PROPERTY_TYPES } from "../../../../lib/lendingPartners";

const TEXT = ["company", "contact_name", "email", "phone", "compensation", "notes"];
const NUMS = ["min_loan", "max_loan", "max_ltv", "min_credit", "min_dscr"];
const BOOLS = ["agreement_on_file", "auto_send", "active"];

function clean(body) {
  const out = {};
  for (const k of TEXT) if (body[k] !== undefined) out[k] = String(body[k] || "").trim().slice(0, k === "notes" || k === "compensation" ? 2000 : 200) || null;
  for (const k of NUMS) if (body[k] !== undefined) {
    const n = body[k] === "" || body[k] === null ? null : Number(String(body[k]).replace(/[$,%\s]/g, ""));
    out[k] = Number.isFinite(n) ? n : null;
  }
  // LTV entered as 80 means 80%.
  if (out.max_ltv && out.max_ltv > 1) out.max_ltv = out.max_ltv / 100;
  for (const k of BOOLS) if (body[k] !== undefined) out[k] = Boolean(body[k]);
  if (body.products !== undefined) out.products = (body.products || []).filter((p) => PARTNER_PRODUCTS.some((x) => x.value === p));
  if (body.property_types !== undefined) out.property_types = (body.property_types || []).filter((p) => PROPERTY_TYPES.some((x) => x.value === p));
  if (body.states !== undefined) {
    const list = Array.isArray(body.states) ? body.states : String(body.states || "").split(/[\s,]+/);
    out.states = [...new Set(list.map((s) => String(s).trim().toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s)))];
  }
  if (out.email) out.email = out.email.toLowerCase();
  return out;
}

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();

  if (req.method === "GET") {
    const { data, error } = await supabase.from("lending_partners").select("*").order("company");
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ partners: data });
  }

  if (req.method === "POST" || req.method === "PATCH") {
    const row = clean(req.body || {});
    if (req.method === "POST") {
      if (!row.company) return res.status(400).json({ error: "Company is required." });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email || "")) return res.status(400).json({ error: "A valid email is required." });
      if (!row.products?.length) return res.status(400).json({ error: "Pick at least one program the partner lends on." });
    }
    row.updated_at = new Date().toISOString();
    const query = req.method === "POST" ? supabase.from("lending_partners").insert(row) : supabase.from("lending_partners").update(row).eq("id", req.body.id);
    const { data, error } = await query.select("*").single();
    if (error) return res.status(500).json({ error: error.message });
    await logPortalEvent({ type: req.method === "POST" ? "admin_partner_create" : "admin_partner_update", userId: admin.id, email: admin.email, resourceType: "lending_partner", resourceId: data.id });
    return res.status(200).json({ partner: data });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

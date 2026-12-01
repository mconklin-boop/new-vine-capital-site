import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { createTitleFile, defaultTitleCompany, loadFile, loadSettings, logTitle } from "../../../../lib/titleFiles";
import { CHECKLIST, PARTY_ROLES, TITLE_STATUSES, TRANSACTION_TYPES } from "../../../../lib/titleShared";

const TEXT = ["property_address", "property_city", "property_state", "property_zip", "property_county", "stewart_file_number", "signing_location", "signing_notes", "lender_name", "lender_contact", "lender_email", "lender_phone", "lender_loan_number", "notes"];
const NUMS = ["purchase_price", "loan_amount", "emd_amount", "emd_received_amount"];
const DATES = ["closing_date", "emd_due_date"];
const STAMPS = ["signing_at", "emd_received_at", "commitment_received_at"];

function clean(body) {
  const out = {};
  for (const k of TEXT) if (body[k] !== undefined) out[k] = String(body[k] ?? "").trim().slice(0, 2000) || null;
  for (const k of NUMS) if (body[k] !== undefined) { const n = Number(String(body[k] ?? "").replace(/[$,\s]/g, "")); out[k] = body[k] === "" || !Number.isFinite(n) ? null : n; }
  for (const k of DATES) if (body[k] !== undefined) out[k] = /^\d{4}-\d{2}-\d{2}$/.test(body[k] || "") ? body[k] : null;
  for (const k of STAMPS) if (body[k] !== undefined) out[k] = body[k] ? new Date(body[k]).toISOString() : null;
  if (body.status !== undefined && TITLE_STATUSES.includes(body.status)) out.status = body.status;
  if (body.transaction_type !== undefined && TRANSACTION_TYPES.includes(body.transaction_type)) out.transaction_type = body.transaction_type;
  const uuid = (v) => (/^[0-9a-f-]{36}$/i.test(String(v || "")) ? v : null);
  if (body.title_company_id !== undefined) out.title_company_id = uuid(body.title_company_id);
  if (out.property_state) out.property_state = out.property_state.toUpperCase().slice(0, 2);
  return out;
}

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();
  try {
    if (req.method === "GET") {
      if (req.query.id) {
        const data = await loadFile(supabase, String(req.query.id));
        if (!data) return res.status(404).json({ error: "Title file not found." });
        return res.status(200).json({ ...data, settings: await loadSettings(supabase) });
      }
      const { data, error } = await supabase.from("title_files").select("id, file_number, source, status, transaction_type, property_address, property_city, property_state, closing_date, lender_name, emd_amount, emd_received_at, updated_at").order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return res.status(200).json({ files: data });
    }

    if (req.method === "POST") {
      const row = clean(req.body || {});
      if (!row.property_address) return res.status(400).json({ error: "Property address is required." });
      const parties = (req.body.parties || []).filter((p) => p?.name && PARTY_ROLES.includes(p.role)).map((p) => ({ role: p.role, name: String(p.name).slice(0, 200), email: p.email ? String(p.email).trim().toLowerCase() : null, phone: p.phone || null, company: p.company || null }));
      if (!row.title_company_id) row.title_company_id = (await defaultTitleCompany(supabase))?.id || null;
      const file = await createTitleFile(supabase, { ...row, source: "Outside" }, { by: admin.email, parties });
      await logPortalEvent({ type: "admin_title_create", userId: admin.id, email: admin.email, resourceType: "title_file", resourceId: file.id });
      return res.status(200).json({ file });
    }

    if (req.method === "PATCH") {
      const { id, checklistKey, done } = req.body || {};
      const current = await loadFile(supabase, id);
      if (!current) return res.status(404).json({ error: "Title file not found." });
      const update = clean(req.body || {});
      if (checklistKey) {
        if (!CHECKLIST.some(([k]) => k === checklistKey)) return res.status(400).json({ error: "Unknown checklist item." });
        update.checklist = { ...(current.file.checklist || {}), [checklistKey]: done ? new Date().toISOString() : null };
        if (checklistKey === "commitment" && done && !current.file.commitment_received_at) update.commitment_received_at = new Date().toISOString();
      }
      update.updated_at = new Date().toISOString();
      const { error } = await supabase.from("title_files").update(update).eq("id", id);
      if (error) throw error;
      if (update.title_company_id && update.title_company_id !== current.file.title_company_id) {
        const { data: co } = await supabase.from("title_companies").select("name").eq("id", update.title_company_id).maybeSingle();
        await logTitle(supabase, id, { summary: `Title company set to ${co?.name || "unknown"}${current.file.stewart_ordered_at ? " (order already sent to the previous company; send a new order)" : ""}`, by: admin.email });
      }
      if (update.status && update.status !== current.file.status) await logTitle(supabase, id, { type: "status", summary: `Status: ${current.file.status} → ${update.status}`, by: admin.email });
      if (checklistKey) await logTitle(supabase, id, { type: "note", summary: `${done ? "Completed" : "Reopened"}: ${CHECKLIST.find(([k]) => k === checklistKey)[1]}`, by: admin.email });
      return res.status(200).json(await loadFile(supabase, id));
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    const missing = /title_(files|settings|parties)/.test(error.message || "") && /does not exist|schema cache/.test(error.message || "");
    return res.status(500).json({ error: missing ? "Title tables not found. Run supabase/title_files.sql in Supabase." : error.message });
  }
}


// Social leads from the "Social Leads Log" sheet (server-side only). Data entry only:
// nothing here emails, texts or otherwise contacts a lead, and nothing touches deal flows.

export const LEAD_BRAND = "New Vine Capital";
export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Converted", "Dead"];

// Sheet column order A-P.
export const SHEET_COLUMNS = ["dateFound", "brand", "source", "name", "postLink", "group", "need", "contactInfo", "leadStatus", "dateCommented", "noRecommentUntil", "nextFollowUp", "portalStatus", "portalId", "loggedBy", "notes"];

const clean = (v, max = 2000) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

// Accepts MM/DD/YYYY, YYYY-MM-DD or a Date-ish string; returns YYYY-MM-DD or null.
export function sheetDate(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

// Normalizes the link so http/https, www and a trailing slash don't create duplicates.
export function normalizeLink(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\.|^m\.|^web\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `https://${host}${path}${u.search}`;
  } catch {
    return s;
  }
}

export function qualifies(row) {
  return String(row.brand || "").trim() === LEAD_BRAND && String(row.portalStatus || "").trim().toLowerCase() === "not added";
}

export function toRecord(row) {
  return {
    source: "Facebook",
    source_detail: clean(row.source, 200),
    brand: clean(row.brand, 200),
    date_found: sheetDate(row.dateFound),
    name: clean(row.name, 200),
    post_link: normalizeLink(row.postLink),
    group_name: clean(row.group, 300),
    need: clean(row.need, 4000),
    contact_info: clean(row.contactInfo, 500),
    lead_status: clean(row.leadStatus, 200),
    date_commented: sheetDate(row.dateCommented),
    no_recomment_until: sheetDate(row.noRecommentUntil),
    next_follow_up: sheetDate(row.nextFollowUp),
    logged_by: clean(row.loggedBy, 200),
    sheet_notes: clean(row.notes, 4000),
    sheet_row: Number.isInteger(row.sheetRow) ? row.sheetRow : null,
  };
}

// Imports rows; returns one result per row: { sheetRow, name, result: added|duplicate|skipped|error, id?, error? }.
export async function importLeads(supabase, rows) {
  const results = [];
  for (const row of rows) {
    const base = { sheetRow: row.sheetRow ?? null, name: row.name || "" };
    if (!qualifies(row)) { results.push({ ...base, result: "skipped", error: "Not a New Vine Capital row marked Not Added" }); continue; }
    const record = toRecord(row);
    if (!record.name || !record.post_link) { results.push({ ...base, result: "error", error: "Name and Post / Profile Link are required" }); continue; }
    try {
      const { data: existing, error: findError } = await supabase.from("social_leads").select("id").eq("post_link", record.post_link).maybeSingle();
      if (findError) throw findError;
      if (existing) { results.push({ ...base, result: "duplicate", id: existing.id }); continue; }
      const { data, error } = await supabase.from("social_leads").insert(record).select("id").single();
      if (error) {
        // Lost a race with another import of the same link: treat as duplicate.
        if (String(error.message).includes("duplicate")) {
          const { data: again } = await supabase.from("social_leads").select("id").eq("post_link", record.post_link).maybeSingle();
          if (again) { results.push({ ...base, result: "duplicate", id: again.id }); continue; }
        }
        throw error;
      }
      results.push({ ...base, result: "added", id: data.id });
    } catch (e) {
      results.push({ ...base, result: "error", error: /social_leads/.test(e.message || "") && /exist|schema/.test(e.message || "") ? "social_leads table not found. Run supabase/social_leads.sql." : e.message });
    }
  }
  return results;
}

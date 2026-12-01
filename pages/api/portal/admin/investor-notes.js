import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { alertPayment } from "../../../../lib/investorAlerts";
import { FREQUENCIES, NOTE_STATUSES } from "../../../../lib/noteMath";

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
const amount = (v) => {
  const n = Number(String(v ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

async function loadAll(supabase) {
  const [{ data: notes, error }, { data: payments }] = await Promise.all([
    supabase.from("investor_notes").select("*, portal_profiles(name, email, entity_name)").order("start_date", { ascending: false }),
    supabase.from("investor_note_payments").select("*").order("payment_date"),
  ]);
  if (error) throw error;
  const byNote = {};
  for (const p of payments || []) (byNote[p.note_id] ||= []).push(p);
  return { notes: notes || [], payments: byNote };
}

export default async function handler(req, res) {
  const admin = await getPortalSession(req, res);
  if (!admin || admin.role !== "Admin") return res.status(403).json({ error: "Admin access required" });
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === "GET") return res.status(200).json(await loadAll(supabase));
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const b = req.body || {};
    let message = "Saved.";

    if (b.action === "create" || b.action === "update") {
      const row = {};
      if (b.investor_id !== undefined) row.investor_id = b.investor_id;
      if (b.deal_id !== undefined) row.deal_id = b.deal_id || null;
      if (b.name !== undefined) row.name = String(b.name).trim().slice(0, 200);
      if (b.principal !== undefined) row.principal = amount(b.principal);
      if (b.rate !== undefined) row.rate = amount(b.rate);
      if (b.payment_frequency !== undefined) row.payment_frequency = FREQUENCIES.includes(b.payment_frequency) ? b.payment_frequency : "Monthly";
      if (b.start_date !== undefined) row.start_date = isDate(b.start_date) ? b.start_date : null;
      if (b.maturity_date !== undefined) row.maturity_date = isDate(b.maturity_date) ? b.maturity_date : null;
      if (b.status !== undefined) row.status = NOTE_STATUSES.includes(b.status) ? b.status : "Active";
      if (b.notes !== undefined) row.notes = String(b.notes || "").slice(0, 2000) || null;
      row.updated_at = new Date().toISOString();
      if (b.action === "create") {
        if (!row.investor_id || !row.name || !row.principal || row.rate === null || row.rate === undefined || !row.start_date) {
          return res.status(400).json({ error: "Investor, note name, principal, rate and start date are required." });
        }
        const { error } = await supabase.from("investor_notes").insert(row);
        if (error) throw error;
        message = "Note added.";
      } else {
        const { error } = await supabase.from("investor_notes").update(row).eq("id", b.id);
        if (error) throw error;
      }
    } else if (b.action === "payment") {
      if (!isDate(b.payment_date)) return res.status(400).json({ error: "Payment date is required." });
      const interest = amount(b.interest) || 0;
      const principal = amount(b.principal) || 0;
      if (!interest && !principal) return res.status(400).json({ error: "Enter an interest or principal amount." });
      const status = b.status === "Scheduled" ? "Scheduled" : "Paid";
      const { data: note } = await supabase.from("investor_notes").select("*").eq("id", b.note_id).single();
      if (!note) return res.status(404).json({ error: "Note not found." });
      const { error } = await supabase.from("investor_note_payments").insert({ note_id: note.id, payment_date: b.payment_date, interest, principal, status, memo: String(b.memo || "").slice(0, 300) || null });
      if (error) throw error;

      if (status === "Paid") {
        // Mark paid off once all principal is back.
        const { data: paid } = await supabase.from("investor_note_payments").select("principal").eq("note_id", note.id).eq("status", "Paid");
        const back = (paid || []).reduce((s, p) => s + Number(p.principal || 0), 0);
        if (back >= Number(note.principal) - 0.005 && note.status !== "Paid Off") {
          await supabase.from("investor_notes").update({ status: "Paid Off", updated_at: new Date().toISOString() }).eq("id", note.id);
        }
        if (b.notify_investor !== false) {
          const alert = await alertPayment(supabase, { investorId: note.investor_id, label: note.name, amount: interest + principal, date: b.payment_date }).catch((e) => ({ error: e.message, sent: [] }));
          message = alert.sent?.length ? `Payment recorded. Investor emailed (${alert.sent.join(", ")}).` : `Payment recorded. Investor email failed${alert.error ? `: ${alert.error}` : ""}.`;
        } else message = "Payment recorded.";
      } else message = "Scheduled payment added.";
    } else if (b.action === "delete-payment") {
      const { error } = await supabase.from("investor_note_payments").delete().eq("id", b.payment_id);
      if (error) throw error;
      message = "Payment removed.";
    } else return res.status(400).json({ error: "Unknown action." });

    await logPortalEvent({ type: `admin_investor_note_${b.action}`, userId: admin.id, email: admin.email, resourceType: "investor_note", resourceId: b.id || b.note_id || null });
    return res.status(200).json({ message, ...(await loadAll(supabase)) });
  } catch (error) {
    return res.status(500).json({ error: error.message?.includes("investor_notes") ? "Investor notes tables not found. Run supabase/investor_notes.sql in Supabase." : error.message });
  }
}

// Loads one investor's notes and payments (server-side only).
import { getSupabaseAdmin } from "./supabaseAdmin";

export async function loadInvestorNotes(investorId) {
  const supabase = getSupabaseAdmin();
  const { data: notes, error } = await supabase.from("investor_notes").select("*").eq("investor_id", investorId).order("start_date", { ascending: false });
  if (error) return { notes: [], payments: {}, error: error.message };
  const ids = (notes || []).map((n) => n.id);
  const payments = {};
  if (ids.length) {
    const { data } = await supabase.from("investor_note_payments").select("*").in("note_id", ids).order("payment_date", { ascending: true });
    for (const p of data || []) (payments[p.note_id] ||= []).push(p);
  }
  return { notes: notes || [], payments, error: null };
}

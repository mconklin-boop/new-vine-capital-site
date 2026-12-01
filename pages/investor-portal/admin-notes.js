import { useMemo, useState } from "react";
import PortalLayout from "../../components/PortalLayout";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { FREQUENCIES, NOTE_STATUSES, noteSummary, portfolioSummary, usd } from "../../lib/noteMath";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white focus:border-[#d5ad62] focus:outline-none";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  const [{ data: investors }, { data: deals }, notesResult, { data: payments }] = await Promise.all([
    supabase.from("portal_profiles").select("id, name, email, entity_name, role").in("role", ["Approved Investor", "Pending Investor"]).order("name"),
    supabase.from("investor_deals").select("id, name").order("created_at", { ascending: false }),
    supabase.from("investor_notes").select("*, portal_profiles(name, email, entity_name)").order("start_date", { ascending: false }),
    supabase.from("investor_note_payments").select("*").order("payment_date"),
  ]);
  const byNote = {};
  for (const p of payments || []) (byNote[p.note_id] ||= []).push(p);
  return {
    props: {
      user: result.props.user,
      investors: investors || [],
      deals: deals || [],
      initialNotes: notesResult.data || [],
      initialPayments: byNote,
      loadError: notesResult.error ? "Investor notes tables not found. Run supabase/investor_notes.sql in Supabase." : "",
      today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }),
    },
  };
}

const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "—");

function PaymentForm({ note, monthly, onDone }) {
  const [form, setForm] = useState({ payment_date: "", interest: monthly ? String(Math.round(monthly * 100) / 100) : "", principal: "", status: "Paid", memo: "", notify_investor: true });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onDone({ action: "payment", note_id: note.id, ...form }); }} className="mt-3 grid gap-2 border-t border-white/10 pt-3 md:grid-cols-6 md:items-end">
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Date<input type="date" required value={form.payment_date} onChange={set("payment_date")} className={inputClass} /></label>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Interest<input value={form.interest} onChange={set("interest")} inputMode="decimal" className={inputClass} /></label>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Principal<input value={form.principal} onChange={set("principal")} inputMode="decimal" className={inputClass} /></label>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Status<select value={form.status} onChange={set("status")} className={inputClass}><option>Paid</option><option>Scheduled</option></select></label>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Memo<input value={form.memo} onChange={set("memo")} className={inputClass} /></label>
      <div className="grid gap-2">
        <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={form.notify_investor} onChange={set("notify_investor")} /> Email investor</label>
        <button className="bg-[#d5ad62] px-4 py-3 text-xs font-black uppercase text-[#11100b]">Record Payment</button>
      </div>
    </form>
  );
}

export default function AdminNotes({ user, investors, deals, initialNotes, initialPayments, loadError, today }) {
  const [notes, setNotes] = useState(initialNotes);
  const [payments, setPayments] = useState(initialPayments);
  const [message, setMessage] = useState(loadError);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(null);
  const [filter, setFilter] = useState("All");
  const blank = { investor_id: "", deal_id: "", name: "", principal: "", rate: "", payment_frequency: "Monthly", start_date: "", maturity_date: "", notes: "" };
  const [form, setForm] = useState(blank);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function post(body) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/investor-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      setNotes(data.notes); setPayments(data.payments); setMessage(data.message);
      return true;
    } catch (e) {
      setMessage(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const visible = useMemo(() => notes.filter((n) => filter === "All" || n.investor_id === filter), [notes, filter]);
  const p = portfolioSummary(visible, payments, { today });

  return (
    <PortalLayout user={user} title="Investor Notes">
      <section className="grid gap-4 md:grid-cols-4">
        {[["Outstanding", usd(p.outstanding)], ["Active notes", p.activeCount], ["Weighted rate", `${p.weightedRate}%`], ["Monthly interest due", usd(p.monthlyIncome)]].map(([l, v]) => <div key={l} className="border border-white/10 bg-[#111613] p-5"><p className="text-xs font-black uppercase text-white/50">{l}</p><p className="mt-2 text-2xl font-black">{v}</p></div>)}
      </section>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Investor<select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputClass}><option value="All">All investors</option>{investors.map((i) => <option key={i.id} value={i.id}>{i.name || i.email}</option>)}</select></label>
        <div className="flex gap-2">
          {filter !== "All" && <a href={`/investor/statement?investor=${filter}`} className="border border-white/20 px-4 py-3 text-xs font-black uppercase text-white/70">Investor Statement</a>}
          <button onClick={() => setAdding(!adding)} className="bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b]">{adding ? "Close" : "Add Note"}</button>
        </div>
      </div>
      {message && <p className="mt-4 border border-white/10 bg-white/5 p-3 text-sm font-bold text-white/80">{message}</p>}

      {adding && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "create", ...form })) { setForm(blank); setAdding(false); } }} className="mt-4 grid gap-3 border border-[#d5ad62]/40 bg-[#111613] p-5 md:grid-cols-3">
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Investor *<select required value={form.investor_id} onChange={set("investor_id")} className={inputClass}><option value="">Select</option>{investors.map((i) => <option key={i.id} value={i.id}>{i.name || i.email}{i.entity_name ? ` (${i.entity_name})` : ""}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Note name *<input required value={form.name} onChange={set("name")} placeholder="Gap Note: Aurora, CO" className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Linked opportunity<select value={form.deal_id} onChange={set("deal_id")} className={inputClass}><option value="">None</option>{deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Principal *<input required value={form.principal} onChange={set("principal")} inputMode="decimal" placeholder="$" className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Rate % *<input required value={form.rate} onChange={set("rate")} inputMode="decimal" placeholder="12" className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Payments<select value={form.payment_frequency} onChange={set("payment_frequency")} className={inputClass}>{FREQUENCIES.map((f) => <option key={f}>{f}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Funded date *<input required type="date" value={form.start_date} onChange={set("start_date")} className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Maturity date<input type="date" value={form.maturity_date} onChange={set("maturity_date")} className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Internal notes<input value={form.notes} onChange={set("notes")} className={inputClass} /></label>
          <button disabled={busy} className="bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b] disabled:opacity-60 md:col-span-3">{busy ? "Saving..." : "Save Note"}</button>
        </form>
      )}

      <section className="mt-6 grid gap-4">
        {visible.map((note) => {
          const s = noteSummary(note, payments[note.id] || [], { today });
          const investor = note.portal_profiles || {};
          return (
            <article key={note.id} className="border border-white/10 bg-[#111613] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-black">{note.name}</p>
                  <p className="text-sm text-white/60">{investor.name || investor.email}{investor.entity_name ? ` · ${investor.entity_name}` : ""} · {usd(note.principal)} at {Number(note.rate)}% · {note.payment_frequency} · {day(note.start_date)} to {day(note.maturity_date)}</p>
                </div>
                <select value={note.status} onChange={(e) => post({ action: "update", id: note.id, status: e.target.value })} className="border border-white/15 bg-[#050605] px-3 py-2 text-xs text-white">{NOTE_STATUSES.map((st) => <option key={st}>{st}</option>)}</select>
              </div>
              <p className="mt-3 text-sm">Outstanding <strong>{usd(s.outstanding)}</strong> · Interest paid <strong>{usd(s.interestPaid)}</strong> · Next <strong>{s.nextPayment ? `${day(s.nextPayment)}${s.nextAmount ? ` (${usd(s.nextAmount)})` : ""}` : "—"}</strong>{s.daysToMaturity !== null && s.outstanding > 0 && s.daysToMaturity <= 30 && <span className="ml-2 text-xs font-black uppercase text-[#f0d99a]">{s.daysToMaturity < 0 ? "Past maturity" : "Matures soon"}</span>}</p>
              {(payments[note.id] || []).length > 0 && (
                <ul className="mt-2 grid gap-1 text-xs text-white/70">
                  {[...payments[note.id]].reverse().map((pay) => <li key={pay.id}>{day(pay.payment_date)} · interest {usd(pay.interest)} · principal {usd(pay.principal)} · {pay.status}{pay.memo ? ` · ${pay.memo}` : ""} <button onClick={() => post({ action: "delete-payment", payment_id: pay.id })} className="ml-2 text-[#ffb6a9]">remove</button></li>)}
                </ul>
              )}
              {paying === note.id ? <PaymentForm note={note} monthly={note.payment_frequency === "Quarterly" ? s.monthlyInterest * 3 : s.monthlyInterest} onDone={async (body) => { if (await post(body)) setPaying(null); }} /> : s.outstanding > 0 && <button onClick={() => setPaying(note.id)} className="mt-3 border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">Record Payment</button>}
            </article>
          );
        })}
        {!visible.length && !loadError && <p className="text-sm text-white/50">No notes yet. Add one when an investor's funds are deployed.</p>}
      </section>
    </PortalLayout>
  );
}

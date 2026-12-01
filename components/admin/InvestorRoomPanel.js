import Link from "next/link";
import { useEffect, useState } from "react";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white focus:border-[#d5ad62] focus:outline-none";
const TYPES = ["1st Position", "2nd Position", "Debt", "EMD", "Equity", "Preferred Equity", "Fund"];

export default function InvestorRoomPanel({ dealId, status }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch(`/api/portal/admin/deal-to-investors?dealId=${dealId}`).then((r) => r.json()).then((d) => {
      setData(d);
      if (d.draft) setForm({ ...d.draft, assignment: "all", profile_ids: [], notify: true });
    }).catch(() => setData({ error: "Could not load." }));
  }, [dealId]);

  async function post(body) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/deal-to-investors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, ...body }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed");
      setMessage(result.message);
      if (result.existing) { setData({ ...data, existing: result.existing }); setOpen(false); }
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <p className="text-sm text-white/50">Loading...</p>;
  if (data.error) return <p className="text-sm text-[#ffb6a9]">{data.error}</p>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  if (data.existing) {
    return (
      <div className="grid gap-2 text-sm">
        <p>Posted as <strong>{data.existing.name}</strong> · {data.existing.status}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/investor/deals/${encodeURIComponent(data.existing.id)}`} className="border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">View as investor</Link>
          <Link href="/investor-portal/admin-investments" className="border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">Edit in Investment Admin</Link>
          <button onClick={() => post({ action: "renotify" })} disabled={busy} className="border border-[#d5ad62]/60 px-3 py-2 text-xs font-black uppercase text-[#d5ad62] disabled:opacity-50">Re-email investors</button>
        </div>
        {message && <p className="text-xs font-bold text-white/70">{message}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="grid gap-2 text-sm">
        <p className="text-white/60">Post this deal to the investor deal room for review and commitments. Investors see the city and state, not the borrower.</p>
        {!["Approved", "In Underwriting", "Fees Paid"].includes(status) && <p className="text-xs text-[#f0d99a]">This deal is {status}. Usually you post deals once they are in underwriting or approved.</p>}
        <button onClick={() => setOpen(true)} className="w-fit bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b]">Create Investor Opportunity</button>
        {message && <p className="text-xs font-bold text-white/70">{message}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); post(form); }} className="grid gap-3 text-xs font-black uppercase text-white/50">
      <label className="grid gap-1">Name<input value={form.name} onChange={set("name")} className={inputClass} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">Type<select value={form.investment_type} onChange={set("investment_type")} className={inputClass}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="grid gap-1">Target return *<input required value={form.target_return} onChange={set("target_return")} placeholder="12% annual, paid monthly" className={inputClass} /></label>
        <label className="grid gap-1">Term<input value={form.term} onChange={set("term")} className={inputClass} /></label>
        <label className="grid gap-1">Raise amount<input value={form.total_raise} onChange={set("total_raise")} inputMode="decimal" className={inputClass} /></label>
        <label className="grid gap-1">Minimum investment<input value={form.minimum_investment} onChange={set("minimum_investment")} inputMode="decimal" placeholder="$" className={inputClass} /></label>
      </div>
      <label className="grid gap-1">Summary investors see<textarea rows={4} value={form.summary} onChange={set("summary")} className={`${inputClass} normal-case`} /></label>
      <div className="grid gap-2 normal-case font-normal text-sm text-white/70">
        <label className="flex items-center gap-2"><input type="radio" checked={form.assignment === "all"} onChange={() => setForm({ ...form, assignment: "all" })} /> All approved investors</label>
        <label className="flex items-center gap-2"><input type="radio" checked={form.assignment === "specific"} onChange={() => setForm({ ...form, assignment: "specific" })} /> Specific investors</label>
        {form.assignment === "specific" && (
          <div className="ml-6 grid max-h-48 gap-1 overflow-y-auto">
            {data.investors.map((i) => (
              <label key={i.id} className="flex items-center gap-2"><input type="checkbox" checked={form.profile_ids.includes(i.id)} onChange={(e) => setForm({ ...form, profile_ids: e.target.checked ? [...form.profile_ids, i.id] : form.profile_ids.filter((x) => x !== i.id) })} />{i.name || i.email}{i.entity_name ? ` (${i.entity_name})` : ""}</label>
            ))}
            {!data.investors.length && <p className="text-xs text-white/50">No approved investors yet.</p>}
          </div>
        )}
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.notify} onChange={set("notify")} /> Email investors now</label>
      </div>
      <div className="flex gap-2">
        <button disabled={busy} className="bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b] disabled:opacity-60">{busy ? "Posting..." : "Post to Deal Room"}</button>
        <button type="button" onClick={() => setOpen(false)} className="border border-white/20 px-4 py-2 text-xs font-black uppercase text-white/70">Cancel</button>
      </div>
      {message && <p className="normal-case text-xs font-bold text-white/70">{message}</p>}
    </form>
  );
}

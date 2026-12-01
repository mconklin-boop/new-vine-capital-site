import { useState } from "react";
import PortalLayout from "../../components/PortalLayout";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { PARTNER_PRODUCTS, PROPERTY_TYPES } from "../../lib/partnerMatching";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white focus:border-[#d5ad62] focus:outline-none";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  const [{ data: partners, error }, { data: matches }] = await Promise.all([
    supabase.from("lending_partners").select("*").order("company"),
    supabase.from("partner_deal_matches").select("partner_id, status"),
  ]);
  const stats = {};
  for (const m of matches || []) {
    const s = (stats[m.partner_id] ||= { sent: 0, interested: 0, funded: 0 });
    s.sent += 1;
    if (["Interested", "Package Sent", "Funded"].includes(m.status)) s.interested += 1;
    if (m.status === "Funded") s.funded += 1;
  }
  return { props: { user: result.props.user, initialPartners: partners || [], stats, loadError: error ? "Lending partner tables not found. Run supabase/lending_partners.sql in Supabase." : "" } };
}

const blank = { company: "", contact_name: "", email: "", phone: "", products: [], states: "", property_types: [], min_loan: "", max_loan: "", max_ltv: "", min_credit: "", min_dscr: "", compensation: "", notes: "", agreement_on_file: false, auto_send: true, active: true };
const fromPartner = (p) => ({ ...blank, ...p, states: (p.states || []).join(", "), max_ltv: p.max_ltv ? Math.round(p.max_ltv * 1000) / 10 : "", min_loan: p.min_loan ?? "", max_loan: p.max_loan ?? "", min_credit: p.min_credit ?? "", min_dscr: p.min_dscr ?? "" });
const money = (v) => (v ? `$${Number(v).toLocaleString("en-US")}` : null);

function Checks({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return <button type="button" key={o.value} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} className={`border px-3 py-2 text-xs font-bold ${on ? "border-[#d5ad62] bg-[#d5ad62]/15 text-[#f0d99a]" : "border-white/15 text-white/60"}`}>{o.label}</button>;
      })}
    </div>
  );
}

function PartnerForm({ initial, onSaved, onCancel }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const F = ({ k, label, ...rest }) => <label className="grid gap-1 text-xs font-black uppercase text-white/55">{label}<input value={form[k]} onChange={set(k)} className={inputClass} {...rest} /></label>;

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/portal/admin/lending-partners", { method: form.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Save failed");
      onSaved(data.partner);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5 border border-[#d5ad62]/40 bg-[#111613] p-5">
      <div className="grid gap-4 md:grid-cols-2">
        {F({ k: "company", label: "Company *" })}
        {F({ k: "contact_name", label: "Contact name" })}
        {F({ k: "email", label: "Email deals go to *", type: "email" })}
        {F({ k: "phone", label: "Phone" })}
      </div>
      <div className="grid gap-2"><p className="text-xs font-black uppercase text-white/55">Programs they lend on *</p><Checks options={PARTNER_PRODUCTS} value={form.products} onChange={(v) => setForm({ ...form, products: v })} /></div>
      <div className="grid gap-2"><p className="text-xs font-black uppercase text-white/55">Property types (none selected = all)</p><Checks options={PROPERTY_TYPES} value={form.property_types} onChange={(v) => setForm({ ...form, property_types: v })} /></div>
      <div className="grid gap-4 md:grid-cols-3">
        {F({ k: "states", label: "States (blank = all)", placeholder: "CO, TX, FL" })}
        {F({ k: "min_loan", label: "Min loan", inputMode: "decimal", placeholder: "$" })}
        {F({ k: "max_loan", label: "Max loan", inputMode: "decimal", placeholder: "$" })}
        {F({ k: "max_ltv", label: "Max LTV %", inputMode: "decimal", placeholder: "80" })}
        {F({ k: "min_credit", label: "Min credit", inputMode: "numeric", placeholder: "660" })}
        {F({ k: "min_dscr", label: "Min DSCR (DSCR loans)", inputMode: "decimal", placeholder: "1.0" })}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-1 text-xs font-black uppercase text-white/55">Your compensation (broker fee / YSP)<textarea value={form.compensation || ""} onChange={set("compensation")} rows={2} className={inputClass} /></label>
        <label className="grid gap-1 text-xs font-black uppercase text-white/55">Notes<textarea value={form.notes || ""} onChange={set("notes")} rows={2} className={inputClass} /></label>
      </div>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.agreement_on_file} onChange={set("agreement_on_file")} /> Broker / fee agreement signed and on file</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.auto_send} onChange={set("auto_send")} /> Auto-send matching deals</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.active} onChange={set("active")} /> Active</label>
      </div>
      {!form.agreement_on_file && form.auto_send && <p className="text-xs text-[#f0d99a]">Deals will not auto-send until the broker agreement is marked on file.</p>}
      {error && <p className="text-sm font-bold text-[#ffb6a9]">{error}</p>}
      <div className="flex gap-3">
        <button disabled={busy} className="bg-[#d5ad62] px-6 py-3 text-sm font-black uppercase text-[#11100b] disabled:opacity-60">{busy ? "Saving..." : "Save Partner"}</button>
        <button type="button" onClick={onCancel} className="border border-white/20 px-6 py-3 text-sm font-black uppercase text-white/70">Cancel</button>
      </div>
    </form>
  );
}

export default function AdminPartners({ user, initialPartners, stats, loadError }) {
  const [partners, setPartners] = useState(initialPartners);
  const [editing, setEditing] = useState(null);
  const saved = (p) => { setPartners((list) => [...list.filter((x) => x.id !== p.id), p].sort((a, b) => a.company.localeCompare(b.company))); setEditing(null); };
  const label = (list, v) => list.find((x) => x.value === v)?.label || v;

  return (
    <PortalLayout user={user} title="Lending Partners">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-white/60">New deals are matched against each partner's criteria. Active partners with an agreement on file and auto-send on get an anonymized summary right away. You send the full file from the deal once they say they are interested.</p>
        {!editing && <button onClick={() => setEditing(blank)} className="bg-[#d5ad62] px-5 py-3 text-sm font-black uppercase text-[#11100b]">Add Partner</button>}
      </div>
      {loadError && <p className="mt-6 border border-[#8a2516]/60 bg-[#8a2516]/15 p-4 text-sm font-bold text-[#ffb6a9]">{loadError}</p>}
      {editing && <div className="mt-6"><PartnerForm initial={editing} onSaved={saved} onCancel={() => setEditing(null)} /></div>}
      <div className="mt-6 grid gap-4">
        {partners.map((p) => {
          const s = stats[p.id] || { sent: 0, interested: 0, funded: 0 };
          const criteria = [
            p.states?.length ? p.states.join(", ") : "All states",
            p.min_loan || p.max_loan ? `${money(p.min_loan) || "$0"} – ${money(p.max_loan) || "no max"}` : null,
            p.max_ltv ? `≤${Math.round(p.max_ltv * 1000) / 10}% LTV` : null,
            p.min_credit ? `${p.min_credit}+ credit` : null,
            p.min_dscr ? `${p.min_dscr}+ DSCR` : null,
          ].filter(Boolean).join(" · ");
          return (
            <div key={p.id} className={`border border-white/10 bg-[#111613] p-5 ${p.active ? "" : "opacity-50"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-black">{p.company} {!p.active && <span className="text-xs text-white/50">(inactive)</span>}</p>
                  <p className="text-sm text-white/60">{[p.contact_name, p.email, p.phone].filter(Boolean).join(" · ")}</p>
                </div>
                <button onClick={() => setEditing(fromPartner(p))} className="border border-white/20 px-4 py-2 text-xs font-black uppercase text-white/70">Edit</button>
              </div>
              <p className="mt-3 text-sm"><strong>{(p.products || []).map((v) => label(PARTNER_PRODUCTS, v)).join(", ")}</strong>{p.property_types?.length ? ` · ${p.property_types.map((v) => label(PROPERTY_TYPES, v)).join(", ")}` : ""}</p>
              <p className="text-sm text-white/60">{criteria}</p>
              <p className="mt-2 text-xs font-black uppercase text-white/50">
                {p.agreement_on_file ? <span className="text-[#9be3b4]">Agreement on file</span> : <span className="text-[#ffb6a9]">No agreement on file</span>} · {p.auto_send && p.agreement_on_file ? "Auto-send on" : "Manual send only"} · {s.sent} sent · {s.interested} interested · {s.funded} funded
              </p>
            </div>
          );
        })}
        {!partners.length && !loadError && !editing && <p className="text-sm text-white/50">No lending partners yet. Add your first one.</p>}
      </div>
    </PortalLayout>
  );
}

import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState } from "react";
import PortalLayout from "../../../components/PortalLayout";
import { requirePortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { cornerstoneAddress, listTitleCompanies, loadSettings } from "../../../lib/titleFiles";
import { fullAddress, money, PARTY_ROLES, TITLE_STATUSES, TRANSACTION_TYPES } from "../../../lib/titleShared";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white focus:border-[#d5ad62] focus:outline-none";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  const { data: files, error } = await supabase.from("title_files").select("id, file_number, source, status, transaction_type, property_address, property_city, property_state, property_zip, closing_date, lender_name, emd_amount, emd_received_at, stewart_ordered_at, title_company_id, updated_at").order("created_at", { ascending: false }).limit(500);
  const settings = error ? {} : await loadSettings(supabase);
  const { error: coError } = await supabase.from("title_companies").select("id").limit(1);
  const companies = coError ? [] : await listTitleCompanies(supabase);
  const { data: partners } = await supabase.from("lending_partners").select("id, company").eq("active", true).order("company");
  const loadError = error ? "Title tables not found. Run supabase/title_files.sql in Supabase." : coError ? "Title companies table not found. Run supabase/title_companies.sql in Supabase." : "";
  return { props: { user: result.props.user, initialFiles: files || [], initialSettings: settings, companies, partners: partners || [], senderSet: Boolean(cornerstoneAddress()), sender: cornerstoneAddress() || "", loadError } };
}

const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) : "—");
const tone = { Closed: "text-[#9be3b4]", Recorded: "text-[#9be3b4]", Cancelled: "text-white/40", "Clear to Close": "text-[#f0d99a]", "Signing Scheduled": "text-[#f0d99a]" };

function Companies({ initial }) {
  const blank = { name: "", order_emails: "", contact_name: "", phone: "", notes: "", is_default: false, active: true };
  const [companies, setCompanies] = useState(initial);
  const [editing, setEditing] = useState(initial.length ? null : blank);
  const [message, setMessage] = useState("");
  async function save(body) {
    setMessage("");
    const response = await fetch("/api/portal/admin/title-actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "company-save", ...body }) });
    const data = await response.json();
    if (!response.ok) { setMessage(data.error); return false; }
    setCompanies(data.companies); setMessage(data.message); return true;
  }
  const set = (k) => (e) => setEditing({ ...editing, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <div className="grid gap-3 border border-white/10 bg-[#111613] p-5">
      <div className="flex items-center justify-between"><p className="text-xs font-black uppercase tracking-[0.16em] text-[#d5ad62]">Title companies</p>{!editing && <button onClick={() => setEditing(blank)} className="text-xs font-black uppercase text-[#d5ad62]">+ Add title company</button>}</div>
      {companies.map((c) => (
        <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 border border-white/10 p-3 text-sm ${c.active ? "" : "opacity-50"}`}>
          <span><strong>{c.name}</strong>{c.is_default && <span className="ml-2 text-xs font-black uppercase text-[#9be3b4]">Default</span>}{!c.active && <span className="ml-2 text-xs uppercase">Inactive</span>}<br /><span className="text-xs text-white/55">{[c.contact_name, c.order_emails, c.phone].filter(Boolean).join(" · ")}</span></span>
          <span className="flex gap-3 text-xs font-black uppercase">
            {!c.is_default && c.active && <button onClick={() => save({ id: c.id, is_default: true })} className="text-white/60">Make default</button>}
            <button onClick={() => setEditing({ ...blank, ...c })} className="text-[#d5ad62]">Edit</button>
          </span>
        </div>
      ))}
      {editing && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await save(editing)) setEditing(null); }} className="grid gap-3 border border-[#d5ad62]/40 p-4 md:grid-cols-2">
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Company name *<input required value={editing.name} onChange={set("name")} placeholder="Stewart Title" className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Order email(s) *<input required value={editing.order_emails} onChange={set("order_emails")} placeholder="orders@..., rep@..." className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Contact name<input value={editing.contact_name || ""} onChange={set("contact_name")} className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50">Phone<input value={editing.phone || ""} onChange={set("phone")} className={inputClass} /></label>
          <label className="grid gap-1 text-xs font-black uppercase text-white/50 md:col-span-2">Notes<input value={editing.notes || ""} onChange={set("notes")} placeholder="Counties, underwriter, turn times" className={inputClass} /></label>
          <div className="flex flex-wrap gap-4 text-sm md:col-span-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={editing.is_default} onChange={set("is_default")} /> Default for new files</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={editing.active} onChange={set("active")} /> Active</label>
          </div>
          <div className="flex gap-2 md:col-span-2"><button className="bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b]">Save Company</button><button type="button" onClick={() => setEditing(null)} className="border border-white/20 px-4 py-2 text-xs font-black uppercase text-white/70">Cancel</button></div>
        </form>
      )}
      {message && <p className="text-xs text-white/70">{message}</p>}
    </div>
  );
}

function Settings({ initial, senderSet, sender }) {
  const [form, setForm] = useState({ cornerstone_phone: initial.cornerstone_phone || "", escrow_instructions: initial.escrow_instructions || "" });
  const [message, setMessage] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setMessage("");
    const response = await fetch("/api/portal/admin/title-actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", ...form }) });
    const data = await response.json();
    setMessage(response.ok ? data.message : data.error);
  }
  return (
    <form onSubmit={save} className="grid gap-4 border border-white/10 bg-[#111613] p-5">
      <p className="text-sm">{senderSet ? <>Title emails send from <strong>{sender}</strong>.</> : <span className="text-[#ffb6a9]">Cornerstone sender not set: add CORNERSTONE_FROM_EMAIL in Vercel and verify the domain in Resend. Title emails and Stewart orders will not send until then.</span>}</p>
      <label className="grid max-w-sm gap-1 text-xs font-black uppercase text-white/50">Cornerstone phone<input value={form.cornerstone_phone} onChange={set("cornerstone_phone")} className={inputClass} /></label>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Escrow wire / ACH instructions
        <textarea rows={5} value={form.escrow_instructions} onChange={set("escrow_instructions")} placeholder="Bank, account name, routing and account numbers, reference format" className={`${inputClass} normal-case`} />
        <span className="normal-case font-normal text-white/45">Shown only to logged-in NVC borrowers with EMD due, and to admins. Never included in any email.</span>
      </label>
      <div className="flex items-center gap-3"><button className="w-fit bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b]">Save Settings</button>{message && <span className="text-xs text-white/70">{message}</span>}</div>
    </form>
  );
}

function NewFile({ companies, partners }) {
  const router = useRouter();
  const [lenderPick, setLenderPick] = useState("");
  const [form, setForm] = useState({ title_company_id: (companies.find((c) => c.is_default && c.active) || companies.find((c) => c.active))?.id || "", transaction_type: "Purchase", property_address: "", property_city: "", property_state: "CO", property_zip: "", property_county: "", purchase_price: "", loan_amount: "", closing_date: "", emd_amount: "", emd_due_date: "", lender_name: "", lender_contact: "", lender_email: "", lender_phone: "" });
  const [parties, setParties] = useState([{ role: "Buyer / Borrower", name: "", email: "", phone: "" }, { role: "Seller", name: "", email: "", phone: "" }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const F = (k, label, extra = {}) => <label key={k} className="grid gap-1 text-xs font-black uppercase text-white/50">{label}<input value={form[k]} onChange={set(k)} className={inputClass} {...extra} /></label>;
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const custom = lenderPick === "other" && form.lender_name;
      const lenderParty = custom ? [{ role: "Lender", name: form.lender_contact || form.lender_name, email: form.lender_email, phone: form.lender_phone, company: form.lender_name }] : [];
      const response = await fetch("/api/portal/admin/title-files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, ...(custom ? {} : { lender_name: "", lender_contact: "", lender_email: "", lender_phone: "" }), parties: [...parties.filter((p) => p.name), ...lenderParty] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      if (lenderPick && lenderPick !== "other") {
        await fetch("/api/portal/admin/title-actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set-lender", fileId: data.file.id, partnerId: lenderPick }) });
      }
      router.push(`/investor-portal/admin-title/${data.file.id}`);
    } catch (err) {
      setError(err.message); setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-4 border border-[#d5ad62]/40 bg-[#111613] p-5">
      <div className="grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Title company<select value={form.title_company_id} onChange={set("title_company_id")} className={inputClass}><option value="">None yet</option>{companies.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Lender<select value={lenderPick} onChange={(e) => setLenderPick(e.target.value)} className={inputClass}><option value="">None / cash</option><option value="nvc">New Vine Capital</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.company}</option>)}<option value="other">Other lender…</option></select></label>
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Transaction<select value={form.transaction_type} onChange={set("transaction_type")} className={inputClass}>{TRANSACTION_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        {F("property_address", "Property address *", { required: true })}
        {F("property_city", "City")}
        <div className="grid grid-cols-2 gap-3">{F("property_state", "State")}{F("property_zip", "ZIP")}</div>
        {F("property_county", "County")}
        {F("purchase_price", "Purchase price", { inputMode: "decimal" })}
        {F("loan_amount", "Loan amount", { inputMode: "decimal" })}
        {F("closing_date", "Closing date", { type: "date" })}
        {F("emd_amount", "EMD amount", { inputMode: "decimal" })}
        {F("emd_due_date", "EMD due", { type: "date" })}
        {lenderPick === "other" && <>{F("lender_name", "Lender company")}{F("lender_contact", "Lender contact")}{F("lender_email", "Lender email", { type: "email" })}{F("lender_phone", "Lender phone")}</>}
      </div>
      <p className="text-xs font-black uppercase text-white/50">Parties</p>
      {parties.map((p, i) => (
        <div key={i} className="grid gap-2 md:grid-cols-4">
          <select value={p.role} onChange={(e) => setParties(parties.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} className={inputClass}>{PARTY_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
          {["name", "email", "phone"].map((k) => <input key={k} placeholder={k[0].toUpperCase() + k.slice(1)} value={p[k]} onChange={(e) => setParties(parties.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} className={inputClass} />)}
        </div>
      ))}
      <button type="button" onClick={() => setParties([...parties, { role: "Buyer Agent", name: "", email: "", phone: "" }])} className="w-fit text-xs font-black uppercase text-[#d5ad62]">+ Add party</button>
      {error && <p className="text-sm font-bold text-[#ffb6a9]">{error}</p>}
      <button disabled={busy} className="w-fit bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b] disabled:opacity-60">{busy ? "Opening..." : "Open Title File"}</button>
    </form>
  );
}

export default function AdminTitle({ user, initialFiles, initialSettings, companies, partners, senderSet, sender, loadError }) {
  const companyName = (id) => companies.find((c) => c.id === id)?.name || "—";
  const [panel, setPanel] = useState(null);
  const [filter, setFilter] = useState("Open");
  const files = useMemo(() => initialFiles.filter((f) => filter === "All" || (filter === "Open" ? !["Closed", "Recorded", "Cancelled"].includes(f.status) : f.status === filter)), [initialFiles, filter]);
  return (
    <PortalLayout user={user} title="Cornerstone Title Files">
      {loadError && <p className="mb-6 border border-[#8a2516]/60 bg-[#8a2516]/15 p-4 text-sm font-bold text-[#ffb6a9]">{loadError}</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Show<select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputClass}>{["Open", "All", ...TITLE_STATUSES].map((s) => <option key={s}>{s}</option>)}</select></label>
        <div className="flex gap-2">
          <button onClick={() => setPanel(panel === "settings" ? null : "settings")} className="border border-white/20 px-4 py-3 text-xs font-black uppercase text-white/70">Title Settings</button>
          <button onClick={() => setPanel(panel === "new" ? null : "new")} className="bg-[#d5ad62] px-4 py-3 text-xs font-black uppercase text-[#11100b]">New Outside File</button>
        </div>
      </div>
      {!senderSet && !loadError && <p className="mt-4 text-sm text-[#f0d99a]">Title emails are off until the Cornerstone sender is set up. Open Title Settings for details.</p>}
      {panel === "settings" && <div className="mt-4 grid gap-4"><Companies initial={companies} /><Settings initial={initialSettings} senderSet={senderSet} sender={sender} /></div>}
      {panel === "new" && <div className="mt-4"><NewFile companies={companies} partners={partners} /></div>}
      {!loadError && !companies.length && panel !== "settings" && <p className="mt-4 text-sm text-[#f0d99a]">Add a title company (like Stewart Title) in Title Settings so orders can go out.</p>}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-xs uppercase text-white/45"><tr><th className="py-2">File</th><th>Property</th><th>Type</th><th>Status</th><th>Closing</th><th>Lender</th><th>EMD</th><th>Title Co.</th></tr></thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.id} className="border-t border-white/10">
                <td className="py-3"><Link href={`/investor-portal/admin-title/${f.id}`} className="font-black text-[#d5ad62] hover:underline">{f.file_number}</Link><span className="ml-2 text-xs text-white/40">{f.source}</span></td>
                <td>{fullAddress(f)}</td>
                <td>{f.transaction_type}</td>
                <td className={`font-bold ${tone[f.status] || ""}`}>{f.status}</td>
                <td>{day(f.closing_date)}</td>
                <td>{f.lender_name || "—"}</td>
                <td>{f.emd_amount ? `${money(f.emd_amount)} ${f.emd_received_at ? "✓" : "due"}` : "—"}</td>
                <td>{companyName(f.title_company_id)} {f.stewart_ordered_at ? <span className="text-xs text-white/50">· ordered</span> : <span className="text-xs text-[#f0d99a]">· not ordered</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!files.length && !loadError && <p className="mt-4 text-sm text-white/50">No title files here yet. NVC deals open a file automatically when approved.</p>}
      </div>
    </PortalLayout>
  );
}

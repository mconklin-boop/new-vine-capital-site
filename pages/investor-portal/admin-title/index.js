import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState } from "react";
import PortalLayout from "../../../components/PortalLayout";
import { requirePortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { cornerstoneAddress, loadSettings } from "../../../lib/titleFiles";
import { fullAddress, money, PARTY_ROLES, TITLE_STATUSES, TRANSACTION_TYPES } from "../../../lib/titleShared";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white focus:border-[#d5ad62] focus:outline-none";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  const { data: files, error } = await supabase.from("title_files").select("id, file_number, source, status, transaction_type, property_address, property_city, property_state, property_zip, closing_date, lender_name, emd_amount, emd_received_at, stewart_ordered_at, updated_at").order("created_at", { ascending: false }).limit(500);
  const settings = error ? {} : await loadSettings(supabase);
  return { props: { user: result.props.user, initialFiles: files || [], initialSettings: settings, senderSet: Boolean(cornerstoneAddress()), sender: cornerstoneAddress() || "", loadError: error ? "Title tables not found. Run supabase/title_files.sql in Supabase." : "" } };
}

const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) : "—");
const tone = { Closed: "text-[#9be3b4]", Recorded: "text-[#9be3b4]", Cancelled: "text-white/40", "Clear to Close": "text-[#f0d99a]", "Signing Scheduled": "text-[#f0d99a]" };

function Settings({ initial, senderSet, sender }) {
  const [form, setForm] = useState({ stewart_order_emails: initial.stewart_order_emails || "", stewart_contact_name: initial.stewart_contact_name || "", cornerstone_phone: initial.cornerstone_phone || "", escrow_instructions: initial.escrow_instructions || "" });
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
      <div className="grid gap-4 md:grid-cols-3">
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Stewart order email(s)<input value={form.stewart_order_emails} onChange={set("stewart_order_emails")} placeholder="orders@stewart.com, rep@stewart.com" className={inputClass} /></label>
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Stewart contact name<input value={form.stewart_contact_name} onChange={set("stewart_contact_name")} className={inputClass} /></label>
        <label className="grid gap-1 text-xs font-black uppercase text-white/50">Cornerstone phone<input value={form.cornerstone_phone} onChange={set("cornerstone_phone")} className={inputClass} /></label>
      </div>
      <label className="grid gap-1 text-xs font-black uppercase text-white/50">Escrow wire / ACH instructions
        <textarea rows={5} value={form.escrow_instructions} onChange={set("escrow_instructions")} placeholder="Bank, account name, routing and account numbers, reference format" className={`${inputClass} normal-case`} />
        <span className="normal-case font-normal text-white/45">Shown only to logged-in NVC borrowers with EMD due, and to admins. Never included in any email.</span>
      </label>
      <div className="flex items-center gap-3"><button className="w-fit bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b]">Save Settings</button>{message && <span className="text-xs text-white/70">{message}</span>}</div>
    </form>
  );
}

function NewFile() {
  const router = useRouter();
  const [form, setForm] = useState({ transaction_type: "Purchase", property_address: "", property_city: "", property_state: "CO", property_zip: "", property_county: "", purchase_price: "", loan_amount: "", closing_date: "", emd_amount: "", emd_due_date: "", lender_name: "", lender_contact: "", lender_email: "", lender_phone: "" });
  const [parties, setParties] = useState([{ role: "Buyer / Borrower", name: "", email: "", phone: "" }, { role: "Seller", name: "", email: "", phone: "" }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const F = (k, label, extra = {}) => <label key={k} className="grid gap-1 text-xs font-black uppercase text-white/50">{label}<input value={form[k]} onChange={set(k)} className={inputClass} {...extra} /></label>;
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const lenderParty = form.lender_name ? [{ role: "Lender", name: form.lender_contact || form.lender_name, email: form.lender_email, phone: form.lender_phone, company: form.lender_name }] : [];
      const response = await fetch("/api/portal/admin/title-files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, parties: [...parties.filter((p) => p.name), ...lenderParty] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      router.push(`/investor-portal/admin-title/${data.file.id}`);
    } catch (err) {
      setError(err.message); setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-4 border border-[#d5ad62]/40 bg-[#111613] p-5">
      <div className="grid gap-3 md:grid-cols-4">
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
        {F("lender_name", "Lender company")}
        {F("lender_contact", "Lender contact")}
        {F("lender_email", "Lender email", { type: "email" })}
        {F("lender_phone", "Lender phone")}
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

export default function AdminTitle({ user, initialFiles, initialSettings, senderSet, sender, loadError }) {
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
      {panel === "settings" && <div className="mt-4"><Settings initial={initialSettings} senderSet={senderSet} sender={sender} /></div>}
      {panel === "new" && <div className="mt-4"><NewFile /></div>}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-xs uppercase text-white/45"><tr><th className="py-2">File</th><th>Property</th><th>Type</th><th>Status</th><th>Closing</th><th>Lender</th><th>EMD</th><th>Stewart</th></tr></thead>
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
                <td>{f.stewart_ordered_at ? "Ordered" : <span className="text-[#f0d99a]">Not ordered</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!files.length && !loadError && <p className="mt-4 text-sm text-white/50">No title files here yet. NVC deals open a file automatically when approved.</p>}
      </div>
    </PortalLayout>
  );
}

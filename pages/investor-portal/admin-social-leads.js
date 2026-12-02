import { useMemo, useState } from "react";
import PortalLayout from "../../components/PortalLayout";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";

const STATUSES = ["New", "Contacted", "Qualified", "Converted", "Dead"];
const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white focus:border-[#d5ad62] focus:outline-none";
const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "—");
const tone = { New: "text-[#f0d99a]", Contacted: "text-white/80", Qualified: "text-[#9be3b4]", Converted: "text-[#9be3b4]", Dead: "text-white/40" };

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const { data, error } = await getSupabaseAdmin().from("social_leads").select("*").order("created_at", { ascending: false }).limit(1000);
  return { props: { user: result.props.user, initialLeads: data || [], loadError: error ? "social_leads table not found. Run supabase/social_leads.sql in Supabase." : "", today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }) } };
}

function Lead({ lead: initial, today }) {
  const [lead, setLead] = useState(initial);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ admin_notes: initial.admin_notes || "", email: initial.email || "", phone: initial.phone || "" });
  const [message, setMessage] = useState("");
  async function save(body) {
    setMessage("");
    const response = await fetch("/api/portal/admin/social-leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: lead.id, ...body }) });
    const data = await response.json();
    if (!response.ok) { setMessage(data.error || "Save failed"); return; }
    setLead(data.lead); setMessage("Saved");
  }
  const due = lead.next_follow_up && lead.next_follow_up <= today && !["Converted", "Dead"].includes(lead.status);
  return (
    <article className="border border-white/10 bg-[#111613] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-black">{lead.name} <span className="text-xs font-bold text-white/45">· {lead.group_name || lead.source_detail || lead.source} · found {day(lead.date_found)}</span></p>
          <p className="mt-2 text-sm leading-6 text-white/85">{lead.need || "No need recorded."}</p>
          <p className="mt-2 text-sm"><a href={lead.post_link} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d5ad62] underline">Open Facebook post ↗</a></p>
        </div>
        <div className="grid gap-2 text-right">
          <select value={lead.status} onChange={(e) => save({ status: e.target.value })} className={`border border-white/15 bg-[#050605] px-3 py-2 text-sm font-bold ${tone[lead.status] || ""}`}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <p className="text-xs text-white/55">Sheet: {lead.lead_status || "—"}</p>
          {lead.next_follow_up && <p className={`text-xs font-bold ${due ? "text-[#ffb6a9]" : "text-white/55"}`}>Follow up {day(lead.next_follow_up)}{due ? " · due" : ""}</p>}
          {lead.no_recomment_until && <p className="text-xs text-white/45">No re-comment until {day(lead.no_recomment_until)}</p>}
        </div>
      </div>
      <button onClick={() => setOpen(!open)} className="mt-3 text-xs font-black uppercase text-white/55">{open ? "Hide details" : "Details & notes"}</button>
      {open && (
        <div className="mt-3 grid gap-3 border-t border-white/10 pt-3 text-sm">
          {lead.contact_info && <p><span className="text-white/50">Contact info (sheet):</span> {lead.contact_info}</p>}
          {lead.sheet_notes && <p className="text-white/70"><span className="text-white/50">Sheet notes:</span> {lead.sheet_notes}</p>}
          <p className="text-xs text-white/45">Commented {day(lead.date_commented)} · logged by {lead.logged_by || "—"} · portal ID {lead.id}</p>
          <div className="grid gap-2 md:grid-cols-2">
            <input value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="Email (when you get it)" className={inputClass} />
            <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="Phone (when you get it)" className={inputClass} />
          </div>
          <textarea rows={3} value={draft.admin_notes} onChange={(e) => setDraft({ ...draft, admin_notes: e.target.value })} placeholder="Your notes" className={inputClass} />
          <div className="flex items-center gap-3"><button onClick={() => save(draft)} className="w-fit bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b]">Save</button>{message && <span className="text-xs text-white/60">{message}</span>}</div>
        </div>
      )}
    </article>
  );
}

export default function AdminSocialLeads({ user, initialLeads, loadError, today }) {
  const [filter, setFilter] = useState("Open");
  const [q, setQ] = useState("");
  const leads = useMemo(() => initialLeads.filter((l) => (filter === "All" || (filter === "Open" ? !["Converted", "Dead"].includes(l.status) : filter === "Follow-up due" ? l.next_follow_up && l.next_follow_up <= today && !["Converted", "Dead"].includes(l.status) : l.status === filter)) && (!q || `${l.name} ${l.need} ${l.group_name}`.toLowerCase().includes(q.toLowerCase()))), [initialLeads, filter, q, today]);
  const counts = STATUSES.map((s) => [s, initialLeads.filter((l) => l.status === s).length]);
  return (
    <PortalLayout user={user} title="Social Leads">
      {loadError && <p className="mb-6 border border-[#8a2516]/60 bg-[#8a2516]/15 p-4 text-sm font-bold text-[#ffb6a9]">{loadError}</p>}
      <p className="text-sm text-white/60">Leads from the Social Leads Log sheet (New Vine Capital rows). Synced hourly 7 AM to 7 PM Mountain. Data entry only: nothing here contacts a lead.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-black uppercase">{counts.map(([s, n]) => <span key={s} className={`border border-white/10 px-3 py-2 ${tone[s]}`}>{s}: {n}</span>)}</div>
      <div className="mt-4 flex flex-wrap gap-3">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white">{["Open", "Follow-up due", "All", ...STATUSES].map((s) => <option key={s}>{s}</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, need, group" className="w-64 border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white" />
      </div>
      <section className="mt-6 grid gap-4">
        {leads.map((l) => <Lead key={l.id} lead={l} today={today} />)}
        {!leads.length && !loadError && <p className="text-sm text-white/50">No leads in this view.</p>}
      </section>
    </PortalLayout>
  );
}

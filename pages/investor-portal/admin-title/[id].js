import Link from "next/link";
import { useState } from "react";
import PortalLayout from "../../../components/PortalLayout";
import { requirePortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { cornerstoneAddress, listTitleCompanies, loadFile, loadSettings } from "../../../lib/titleFiles";
import { CHECKLIST, fullAddress, money, PARTY_ROLES, TITLE_DOC_LABELS, TITLE_STATUSES, TITLE_TEMPLATES, TRANSACTION_TYPES } from "../../../lib/titleShared";

const inputClass = "w-full border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white focus:border-[#d5ad62] focus:outline-none";
const stamp = (v) => (v ? new Date(v).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" }) : "");
const toLocalInput = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  const data = await loadFile(supabase, String(context.params.id));
  if (!data) return { notFound: true };
  const [settings, companies] = await Promise.all([loadSettings(supabase), listTitleCompanies(supabase).catch(() => [])]);
  return { props: { user: result.props.user, initial: data, companies, settings: { cornerstone_phone: settings.cornerstone_phone || "", sender_email: settings.sender_email || "" }, senderSet: Boolean(cornerstoneAddress()) } };
}

function Section({ title, right, children }) {
  return (
    <section className="border border-white/10 bg-[#111613] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs font-black uppercase tracking-[0.16em] text-[#d5ad62]">{title}</p>{right}</div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function TitleFile({ user, initial, companies, settings, senderSet }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const { file, parties, activity, docs } = data;
  const companyName = companies.find((c) => c.id === file.title_company_id)?.name || "Title Company";
  const [form, setForm] = useState(() => ({ ...file, signing_at: toLocalInput(file.signing_at) }));
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function call(url, method, body, label) {
    setBusy(label); setMessage("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed");
      if (result.file) { setData({ file: result.file, parties: result.parties, activity: result.activity, docs: result.docs }); }
      setMessage(result.message || "Saved.");
      return result;
    } catch (e) {
      setMessage(e.message);
      return null;
    } finally {
      setBusy("");
    }
  }
  const patch = (body, label = "save") => call("/api/portal/admin/title-files", "PATCH", { id: file.id, ...body }, label).then((r) => { if (r?.file) setForm((f) => ({ ...f, ...r.file, signing_at: toLocalInput(r.file.signing_at) })); return r; });
  const action = (body, label) => call("/api/portal/admin/title-actions", "POST", { fileId: file.id, ...body }, label);
  const saveFields = (keys) => patch(Object.fromEntries(keys.map((k) => [k, k === "signing_at" ? (form.signing_at ? new Date(form.signing_at).toISOString() : "") : form[k] ?? ""])), "save");
  const F = (k, label, extra = {}) => <label key={k} className="grid gap-1 text-xs font-black uppercase text-white/50">{label}<input value={form[k] ?? ""} onChange={set(k)} className={inputClass} {...extra} /></label>;

  // Email composer
  const [tpl, setTpl] = useState("intro");
  const [mail, setMail] = useState(null);
  function startEmail(key) {
    const t = TITLE_TEMPLATES[key];
    const built = t.build({ ...file }, settings);
    const to = parties.filter((p) => p.email && t.roles.includes(p.role)).map((p) => p.email);
    setTpl(key); setMail({ ...built, to, cc: [] });
  }
  const toggle = (list, email) => (list.includes(email) ? list.filter((e) => e !== email) : [...list, email]);

  // Party add
  const [party, setParty] = useState({ role: "Seller", name: "", email: "", phone: "", company: "" });
  // Document upload
  const [docLabel, setDocLabel] = useState("Purchase Contract");
  async function upload(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = await action({ action: "upload-url", label: docLabel, fileName: f.name }, "upload");
    if (!r?.path) return;
    setBusy("upload");
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await supabase.storage.from("title-documents").uploadToSignedUrl(r.path, r.token, f, { contentType: f.type || "application/octet-stream" });
    if (error) { setBusy(""); setMessage(`Upload failed: ${error.message}`); return; }
    await action({ action: "record-doc", label: docLabel, fileName: f.name, path: r.path }, "upload");
    e.target.value = "";
  }
  async function viewDoc(id) {
    const r = await call("/api/portal/admin/title-actions", "POST", { fileId: file.id, action: "doc-url", docId: id }, `doc${id}`);
    if (r?.url) window.open(r.url, "_blank", "noopener");
  }
  const [note, setNote] = useState("");
  const [wireCode, setWireCode] = useState(null);
  async function sendWireLink(p) {
    if (!window.confirm(`Email ${p.name} a secure wire-instructions link? You will get a code to read to them by phone.`)) return;
    const r = await action({ action: "wire-link", partyId: p.id }, `wire${p.id}`);
    if (r?.wireCode) setWireCode(r.wireCode);
  }
  const [emd, setEmd] = useState({ amount: file.emd_amount || "", date: "" });

  return (
    <PortalLayout user={user} title={`Title File ${file.file_number}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xl font-black">{fullAddress(file) || "No address yet"}</p>
          <p className="text-sm text-white/60">{file.transaction_type} · {file.source === "NVC" && file.deal_id ? <Link href={`/investor-portal/admin-deals/${file.deal_id}`} className="text-[#d5ad62] underline">NVC deal</Link> : "Outside file"}{file.stewart_file_number ? ` · ${companyName} #${file.stewart_file_number}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={file.status} onChange={(e) => patch({ status: e.target.value }, "status")} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white">{TITLE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={file.title_company_id || ""} onChange={(e) => patch({ title_company_id: e.target.value }, "company")} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white"><option value="">Title company…</option>{companies.filter((c) => c.active || c.id === file.title_company_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button onClick={() => action({ action: "order-title" }, "order")} disabled={!!busy || !file.title_company_id} className={`${file.stewart_ordered_at ? "border border-white/20 text-white/70" : "bg-[#d5ad62] text-[#11100b]"} px-4 py-2 text-xs font-black uppercase disabled:opacity-50`}>{busy === "order" ? "Sending..." : `${file.stewart_ordered_at ? "Resend Order to" : "Order Title from"} ${companyName}`}</button>
          <Link href="/investor-portal/admin-title" className="text-xs font-black uppercase text-white/50">All files</Link>
        </div>
      </div>
      {file.stewart_ordered_at && <p className="mt-2 text-xs text-white/50">Title order sent {stamp(file.stewart_ordered_at)}{file.commitment_received_at ? ` · Commitment received ${stamp(file.commitment_received_at)}` : ""}</p>}
      {!senderSet && <p className="mt-3 text-sm text-[#f0d99a]">Cornerstone sender not set up yet, so emails and title orders can't send.</p>}
      {!companies.length && <p className="mt-1 text-sm text-[#f0d99a]">No title companies yet. Add one in Title Settings.</p>}
      {message && <p className="mt-3 border border-white/10 bg-white/5 p-3 text-sm font-bold text-white/80">{message}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="grid content-start gap-6">
          <Section title="Transaction" right={<button onClick={() => saveFields(["transaction_type", "property_address", "property_city", "property_state", "property_zip", "property_county", "purchase_price", "loan_amount", "closing_date", "stewart_file_number"])} className="text-xs font-black uppercase text-[#d5ad62]">Save</button>}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-xs font-black uppercase text-white/50">Type<select value={form.transaction_type} onChange={set("transaction_type")} className={inputClass}>{TRANSACTION_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
              {F("property_address", "Address")}{F("property_city", "City")}{F("property_state", "State")}{F("property_zip", "ZIP")}{F("property_county", "County")}
              {F("purchase_price", "Purchase price", { inputMode: "decimal" })}{F("loan_amount", "Loan amount", { inputMode: "decimal" })}{F("closing_date", "Closing date", { type: "date" })}
              {F("stewart_file_number", "Title company file #")}
            </div>
          </Section>

          <Section title="Email from Cornerstone">
            <div className="flex flex-wrap gap-2">{Object.entries(TITLE_TEMPLATES).map(([k, t]) => <button key={k} onClick={() => startEmail(k)} className={`border px-3 py-2 text-xs font-bold ${mail && tpl === k ? "border-[#d5ad62] text-[#f0d99a]" : "border-white/15 text-white/70"}`}>{t.label}</button>)}</div>
            {mail && (
              <div className="mt-4 grid gap-3">
                <div className="grid gap-1 text-sm">
                  <p className="text-xs font-black uppercase text-white/50">To</p>
                  {parties.filter((p) => p.email).map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" checked={mail.to.includes(p.email)} onChange={() => setMail({ ...mail, to: toggle(mail.to, p.email) })} />{p.role}: {p.name} &lt;{p.email}&gt;</label>)}
                  {!parties.some((p) => p.email) && <p className="text-xs text-white/50">Add parties with email addresses first.</p>}
                </div>
                <input value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} className={inputClass} />
                <textarea rows={14} value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} className={`${inputClass} font-mono text-xs`} />
                <div className="flex gap-2">
                  <button onClick={async () => { const r = await action({ action: "send-email", template: tpl, to: mail.to, subject: mail.subject, body: mail.body }, "send"); if (r) setMail(null); }} disabled={!!busy || !mail.to.length} className="bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b] disabled:opacity-50">{busy === "send" ? "Sending..." : "Send"}</button>
                  <button onClick={() => setMail(null)} className="border border-white/20 px-4 py-2 text-xs font-black uppercase text-white/70">Cancel</button>
                </div>
                <p className="text-xs text-white/45">Sent from {settings.sender_email || "the Cornerstone address"}. Never put wire instructions in an email; the portal blocks messages that look like they contain them.</p>
              </div>
            )}
          </Section>

          <Section title="Documents">
            <div className="flex flex-wrap items-center gap-2">
              <select value={docLabel} onChange={(e) => setDocLabel(e.target.value)} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white">{TITLE_DOC_LABELS.map((l) => <option key={l}>{l}</option>)}</select>
              <label className="cursor-pointer border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">{busy === "upload" ? "Uploading..." : "Upload file"}<input type="file" className="hidden" onChange={upload} disabled={!!busy} /></label>
            </div>
            <ul className="mt-3 grid gap-1 text-sm">{docs.map((d) => <li key={d.id}><button onClick={() => viewDoc(d.id)} className="text-left text-[#d5ad62] hover:underline">{d.label}: {d.file_name}</button> <span className="text-xs text-white/40">{stamp(d.created_at)}</span></li>)}</ul>
            {!docs.length && <p className="mt-3 text-xs text-white/50">Uploading a Title Commitment checks it off and moves the file to Commitment Received. Purchase Contract and Assignment uploads are linked in the Stewart order.</p>}
          </Section>

          <Section title="Activity">
            <div className="flex gap-2"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" className={inputClass} /><button onClick={async () => { if (await action({ action: "note", note }, "note")) setNote(""); }} className="border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">Add</button></div>
            <ul className="mt-3 grid max-h-96 gap-2 overflow-y-auto text-sm">{activity.map((a) => <li key={a.id} className="border-b border-white/5 pb-2"><p>{a.summary}</p><p className="text-xs text-white/40">{stamp(a.created_at)} · {a.created_by}</p></li>)}</ul>
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title="Checklist">
            <ul className="grid gap-2 text-sm">{CHECKLIST.map(([k, label]) => <li key={k}><label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(file.checklist?.[k])} onChange={(e) => patch({ checklistKey: k, done: e.target.checked }, k)} /><span className={file.checklist?.[k] ? "text-white/50 line-through" : ""}>{label}</span></label></li>)}</ul>
          </Section>

          <Section title="Parties">
            <ul className="grid gap-2 text-sm">{parties.map((p) => <li key={p.id} className="flex justify-between gap-2"><span><span className="text-white/50">{p.role}:</span> {p.name}{p.company && !p.name.includes(p.company) ? `, ${p.company}` : ""}<br /><span className="text-xs text-white/50">{[p.email, p.phone].filter(Boolean).join(" · ")}</span></span><span className="flex shrink-0 flex-col items-end gap-1">{p.email && ["Buyer / Borrower", "Seller", "Wholesaler", "Other"].includes(p.role) && <button onClick={() => sendWireLink(p)} disabled={!!busy} className="text-xs font-black uppercase text-[#d5ad62]">{busy === `wire${p.id}` ? "Sending..." : "Send wire link"}</button>}<button onClick={() => action({ action: "remove-party", partyId: p.id }, `rm${p.id}`)} className="text-xs text-[#ffb6a9]">remove</button></span></li>)}</ul>
            {wireCode && (
              <div className="mt-3 border border-[#d5ad62] bg-[#d5ad62]/15 p-4">
                <p className="text-xs font-black uppercase text-[#d5ad62]">Read this code to {wireCode.name} by phone</p>
                <p className="mt-1 font-mono text-3xl tracking-[0.3em]">{wireCode.code}</p>
                <p className="mt-1 text-xs text-white/60">{wireCode.phone ? `Call ${wireCode.phone}. ` : ""}Call a number you already have for them, not one from an email. Shown only once; expires {stamp(wireCode.expiresAt)}.</p>
                <button onClick={() => setWireCode(null)} className="mt-2 text-xs font-black uppercase text-white/60">I've given the code</button>
              </div>
            )}
            <div className="mt-3 grid gap-2">
              <select value={party.role} onChange={(e) => setParty({ ...party, role: e.target.value })} className={inputClass}>{PARTY_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
              {["name", "company", "email", "phone"].map((k) => <input key={k} placeholder={k[0].toUpperCase() + k.slice(1)} value={party[k]} onChange={(e) => setParty({ ...party, [k]: e.target.value })} className={inputClass} />)}
              <button onClick={async () => { if (await action({ action: "add-party", ...party }, "party")) setParty({ role: "Seller", name: "", email: "", phone: "", company: "" }); }} className="w-fit border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70">Add Party</button>
            </div>
          </Section>

          <Section title="Earnest money" right={<button onClick={() => saveFields(["emd_amount", "emd_due_date"])} className="text-xs font-black uppercase text-[#d5ad62]">Save</button>}>
            <div className="grid grid-cols-2 gap-3">{F("emd_amount", "Amount", { inputMode: "decimal" })}{F("emd_due_date", "Due", { type: "date" })}</div>
            <p className="mt-3 text-sm">{file.emd_received_at ? <span className="text-[#9be3b4]">Received {money(file.emd_received_amount)} on {stamp(file.emd_received_at)}</span> : file.emd_requested_at ? `Requested ${stamp(file.emd_requested_at)}` : "Not requested yet"}</p>
            {!file.emd_received_at && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <input value={emd.amount} onChange={(e) => setEmd({ ...emd, amount: e.target.value })} placeholder="Amount received" className="w-36 border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white" />
                <input type="date" value={emd.date} onChange={(e) => setEmd({ ...emd, date: e.target.value })} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white" />
                <button onClick={() => action({ action: "emd-received", ...emd }, "emd")} className="border border-[#9be3b4]/50 px-3 py-2 text-xs font-black uppercase text-[#9be3b4]">Mark Received</button>
              </div>
            )}
          </Section>

          <Section title="Signing" right={<button onClick={() => saveFields(["signing_at", "signing_location", "signing_notes"])} className="text-xs font-black uppercase text-[#d5ad62]">Save</button>}>
            <div className="grid gap-3">{F("signing_at", "Date and time", { type: "datetime-local" })}{F("signing_location", "Location / notary")}<label className="grid gap-1 text-xs font-black uppercase text-white/50">Notes for signers<textarea rows={2} value={form.signing_notes || ""} onChange={set("signing_notes")} className={inputClass} /></label></div>
          </Section>

          <Section title="Lender" right={<button onClick={() => saveFields(["lender_name", "lender_contact", "lender_email", "lender_phone", "lender_loan_number"])} className="text-xs font-black uppercase text-[#d5ad62]">Save</button>}>
            {file.deal_id && <p className="mb-3 text-xs text-white/50">Set on the <Link href={`/investor-portal/admin-deals/${file.deal_id}`} className="text-[#d5ad62] underline">NVC deal</Link> under Lending partners. Edit here only for corrections.</p>}
            <div className="grid gap-3">{F("lender_name", "Company")}{F("lender_contact", "Contact")}{F("lender_email", "Email")}{F("lender_phone", "Phone")}{F("lender_loan_number", "Loan #")}</div>
          </Section>
        </div>
      </div>
    </PortalLayout>
  );
}

import Link from "next/link";
import { useState } from "react";

// Cornerstone title file for an NVC deal: link to it, or open one manually.
export default function TitleLinkPanel({ deal }) {
  const [fileId, setFileId] = useState(deal.title_file_id || null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function open() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/title-actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open-from-deal", dealId: deal.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      setFileId(data.file.id); setMessage(data.message);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2 text-sm">
      {fileId ? (
        <Link href={`/investor-portal/admin-title/${fileId}`} className="w-fit bg-[#d5ad62] px-4 py-2 text-xs font-black uppercase text-[#11100b]">Open Cornerstone Title File</Link>
      ) : (
        <>
          <p className="text-white/60">Title opens automatically and the order goes to your default title company when this deal is marked Approved. Open it early if you need to.</p>
          <button onClick={open} disabled={busy} className="w-fit border border-[#d5ad62]/60 px-4 py-2 text-xs font-black uppercase text-[#d5ad62] disabled:opacity-50">{busy ? "Opening..." : "Open Title File Now"}</button>
        </>
      )}
      {message && <p className="text-xs text-white/60">{message}</p>}
    </div>
  );
}

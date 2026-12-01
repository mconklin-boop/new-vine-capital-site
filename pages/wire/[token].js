// Cornerstone secure wire instructions: link from email + 6-digit code given by phone.
import Head from "next/head";
import { useEffect, useState } from "react";

export async function getServerSideProps({ params, res }) {
  res.setHeader("Cache-Control", "no-store");
  return { props: { token: String(params.token) } };
}

export default function WireInstructions({ token }) {
  const [state, setState] = useState({ loading: true });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(body) {
    const response = await fetch("/api/wire/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    return { ok: response.ok, data: await response.json() };
  }
  useEffect(() => { post({}).then(({ ok, data }) => setState(ok ? { needsCode: true } : { error: data.error })); }, []);

  async function submit(e) {
    e.preventDefault(); setBusy(true);
    const { ok, data } = await post({ code });
    setBusy(false);
    if (ok) { setState({ data: data.data }); setCode(""); } else setState({ needsCode: !/locked|expired|replaced|maximum|not valid/i.test(data.error), error: data.error });
  }

  return (
    <main className="min-h-screen bg-[#f4f1e9] px-5 py-12 text-[#050605]">
      <Head><title>Secure Wire Instructions | Cornerstone Settlement Group</title><meta name="robots" content="noindex, nofollow" /><meta name="referrer" content="no-referrer" /></Head>
      <div className="mx-auto max-w-xl border border-[#d8d2c4] bg-white p-8 shadow-xl">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1f5b3f]">Cornerstone Settlement Group</p>
        <h1 className="mt-3 font-serif text-4xl">Secure Wire Instructions</h1>
        {state.loading && <p className="mt-6 text-sm">Checking your link...</p>}
        {state.error && <p className="mt-6 border-l-4 border-[#8a2516] bg-[#fbeeec] p-4 text-sm font-bold text-[#8a2516]">{state.error}</p>}
        {state.needsCode && (
          <form onSubmit={submit} className="mt-6 grid gap-3">
            <label className="grid gap-2 text-sm font-bold">Enter the 6-digit code Cornerstone gave you by phone
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="border border-[#d8d2c4] px-4 py-3 text-2xl tracking-[0.4em]" />
            </label>
            <button disabled={busy || code.length !== 6} className="bg-[#050605] px-6 py-3 text-sm font-black uppercase text-white disabled:opacity-40">{busy ? "Checking..." : "View Instructions"}</button>
            <p className="text-xs text-[#5e6962]">No code yet? Call Cornerstone using a phone number you know is ours. Never use a number from an unexpected email.</p>
          </form>
        )}
        {state.data && (
          <div className="mt-6 grid gap-4">
            <p className="text-sm">File <strong>{state.data.fileNumber}</strong> · {state.data.property}{state.data.emdAmount ? <> · Earnest money: <strong>${Number(state.data.emdAmount).toLocaleString("en-US")}</strong></> : null}</p>
            <pre className="whitespace-pre-wrap border border-[#d8d2c4] bg-[#fbfaf6] p-4 font-mono text-sm">{state.data.instructions}</pre>
            <p className="text-sm">Include file number <strong>{state.data.reference}</strong> in the wire memo.</p>
            <p className="border-l-4 border-[#8a2516] bg-[#fbeeec] p-4 text-sm font-bold text-[#8a2516]">Before you send money, call Cornerstone{state.data.phone ? ` at ${state.data.phone}` : ""} to confirm these instructions. Cornerstone never sends or changes wire instructions by email.</p>
          </div>
        )}
      </div>
    </main>
  );
}

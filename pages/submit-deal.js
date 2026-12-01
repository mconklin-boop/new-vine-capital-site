import Head from "next/head";
import { useState } from "react";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import DealForm from "../components/DealForm";
import { Eyebrow } from "../components/ProductSections";
import { getPortalSession } from "../lib/portalAuth";

// Logged-in borrowers submit from their portal so the deal lands on their account.
export async function getServerSideProps({ req, res, query }) {
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (user?.role === "Borrower") {
    const product = typeof query.product === "string" ? `?product=${encodeURIComponent(query.product)}` : "";
    return { redirect: { destination: `/borrower/new-deal${product}`, permanent: false } };
  }
  return { props: {} };
}

export default function SubmitDeal() {
  const [sentTo, setSentTo] = useState("");

  return (
    <div className="min-h-screen bg-[#050605] text-white">
      <Head><title>Submit a Deal | New Vine Capital</title><meta name="description" content="Submit a real estate or business financing request to New Vine Capital." /></Head>
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-16 lg:px-8">
        {sentTo ? (
          <section className="border border-[#d5ad62]/40 bg-[#111613] p-8 md:p-12">
            <Eyebrow>Submission received</Eyebrow>
            <h1 className="mt-4 font-serif text-4xl leading-tight md:text-5xl">Thanks. Your deal is in.</h1>
            <p className="mt-5 text-lg leading-8 text-white/70">We sent a confirmation to {sentTo} with a link to your borrower portal, where you can track the deal, upload documents and submit future deals. Need us sooner? Call 720-817-4277.</p>
            <p className="mt-6 text-xs leading-6 text-white/45">Receipt of a submission is not a loan approval or commitment. All financing is subject to underwriting and final approval.</p>
          </section>
        ) : (
          <>
            <Eyebrow>Submit a Deal</Eyebrow>
            <h1 className="mt-4 font-serif text-4xl leading-tight md:text-6xl">Tell us about the deal.</h1>
            <p className="mt-5 text-lg leading-8 text-white/70">Takes about five minutes. Fill in what you know; we will follow up on anything missing.</p>
            <p className="mt-3 text-sm text-white/50">Already have a borrower portal? <a href="/borrower/login" className="font-black text-[#d5ad62] hover:underline">Log in</a> to submit from there.</p>
            <DealForm onSubmitted={(data, form) => { setSentTo(form.contactEmail); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

import Link from "next/link";
import Head from "next/head";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";
import { COMPANY } from "../lib/company";

export const LEGAL_LINKS = [
  ["/terms-of-service", "Terms of Service"],
  ["/privacy-policy", "Privacy Policy"],
  ["/fee-policy", "Fee & Refund Policy"],
  ["/disclosures", "Disclosures"],
];

// Shared layout for the compliance pages. `sections` is [title, paragraphs or bullet arrays].
export default function LegalPage({ eyebrow, title, intro, sections, path }) {
  return (
    <div className="min-h-screen bg-[#050605] text-white">
      <Head>
        <title>{`${title} | New Vine Capital`}</title>
        <meta name="description" content={intro} />
      </Head>
      <SiteHeader />
      <main>
        <section className="nvc-page-bg px-5 py-24 lg:px-8">
          <div className="mx-auto max-w-7xl py-12">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#d5ad62]">{eyebrow}</p>
            <h1 className="mt-5 max-w-5xl font-serif text-5xl leading-tight md:text-7xl">{title}</h1>
            <p className="mt-6 max-w-3xl text-xl leading-8 text-white/75">{intro}</p>
            <p className="mt-5 text-sm font-bold uppercase tracking-wide text-white/55">Effective Date: {COMPANY.policiesEffective}</p>
          </div>
        </section>

        <section className="bg-white px-5 py-20 text-[#050605] lg:px-8">
          <div className="mx-auto grid max-w-5xl gap-12">
            <nav className="flex flex-wrap gap-2 text-xs font-black uppercase">
              {LEGAL_LINKS.map(([href, label]) => (
                <Link key={href} href={href} className={`border px-3 py-2 ${href === path ? "border-[#050605] bg-[#050605] text-white" : "border-[#d8d2c4] text-[#4d5a52] hover:border-[#050605]"}`}>{label}</Link>
              ))}
            </nav>
            {sections.map(([heading, body]) => (
              <section key={heading}>
                <h2 className="font-serif text-3xl leading-tight md:text-4xl">{heading}</h2>
                <div className="mt-5 grid gap-3 text-base leading-7 text-[#53615a]">
                  {(Array.isArray(body) ? body : [body]).map((item, i) =>
                    Array.isArray(item) ? (
                      <ul key={i} className="grid gap-2 pl-5">{item.map((li) => <li key={li} className="list-disc">{li}</li>)}</ul>
                    ) : typeof item === "string" ? (
                      <p key={i}>{item}</p>
                    ) : (
                      <div key={i}>{item}</div>
                    )
                  )}
                </div>
              </section>
            ))}
            <section className="border border-[#d8d2c4] bg-[#fbfaf6] p-7">
              <h2 className="font-serif text-3xl leading-tight">Contact</h2>
              <div className="mt-4 grid gap-1 text-[#25342c]">
                <p><strong>{COMPANY.brand}</strong> ({COMPANY.legalName})</p>
                <p>{COMPANY.address}</p>
                <p>{COMPANY.phone} · {COMPANY.email}</p>
              </div>
            </section>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

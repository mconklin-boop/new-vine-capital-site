import Link from "next/link";
import BorrowerLayout from "../../components/BorrowerLayout";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { borrowerStage, checklistFor } from "../../lib/borrowerDocs";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { allowBorrower: true, loginPath: "/borrower/login" });
  if (!result.props?.user) return result;
  const user = result.props.user;
  const supabase = getSupabaseAdmin();
  const { data: deals } = await supabase
    .from("deal_submissions")
    .select("id, created_at, product, status, fee_status, form_data, screen_result, property_address, property_city, property_state, loan_amount")
    .eq("borrower_user_id", user.id)
    .order("created_at", { ascending: false });
  if ((deals || []).length === 1) return { redirect: { destination: `/borrower/deals/${deals[0].id}`, permanent: false } };
  const ids = (deals || []).map((d) => d.id);
  const { data: docs } = ids.length ? await supabase.from("borrower_documents").select("deal_id, requirement_key, status").in("deal_id", ids) : { data: [] };
  const summaries = (deals || []).map((d) => {
    const required = checklistFor(d.product, d.form_data || {});
    const have = new Set((docs || []).filter((x) => x.deal_id === d.id && x.status !== "Needs Revision").map((x) => x.requirement_key));
    return {
      id: d.id,
      created_at: d.created_at,
      title: d.screen_result?.productLabel || d.product,
      where: [d.property_address, d.property_city, d.property_state].filter(Boolean).join(", "),
      loan: d.loan_amount,
      stage: borrowerStage(d).label,
      docs: `${required.filter((r) => have.has(r.key)).length} of ${required.length}`,
    };
  });
  return { props: { user, deals: summaries } };
}

export default function BorrowerHome({ user, deals }) {
  return (
    <BorrowerLayout user={user} title={`Welcome, ${String(user.name || "").split(" ")[0]}`}>
      <p className="mt-3 text-white/65">Your New Vine Capital requests.</p>
      <div className="mt-8 grid gap-4">
        {deals.length === 0 && (
          <div className="border border-white/10 bg-[#111613] p-7 text-white/65">
            No deals yet. <Link href="/borrower/new-deal" className="font-black text-[#d5ad62] hover:underline">Submit a deal</Link> to get started.
          </div>
        )}
        {deals.map((d) => (
          <Link key={d.id} href={`/borrower/deals/${d.id}`} className="grid gap-2 border border-white/10 bg-[#111613] p-6 transition hover:border-[#d5ad62]/70 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="text-xl font-black">{d.title}{d.loan ? ` · $${Number(d.loan).toLocaleString("en-US")}` : ""}</p>
              <p className="text-sm text-white/55">{d.where || "Submitted"} · {new Date(d.created_at).toLocaleDateString("en-US", { timeZone: "America/Denver" })}</p>
            </div>
            <div className="flex gap-3 text-xs font-black uppercase">
              <span className="border border-[#d5ad62]/60 px-3 py-2 text-[#d5ad62]">{d.stage}</span>
              <span className="border border-white/15 px-3 py-2 text-white/60">Docs {d.docs}</span>
            </div>
          </Link>
        ))}
      </div>
      {deals.length > 0 && <Link href="/borrower/new-deal" className="mt-8 inline-flex border border-white/20 px-5 py-3 text-xs font-black uppercase text-white/70 hover:border-[#d5ad62]">Submit another deal</Link>}
    </BorrowerLayout>
  );
}

import { useRouter } from "next/router";
import BorrowerLayout from "../../components/BorrowerLayout";
import DealForm from "../../components/DealForm";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { allowBorrower: true, loginPath: "/borrower/login" });
  if (!result.props?.user) return result;
  const user = result.props.user;
  const { data: profile } = await getSupabaseAdmin().from("portal_profiles").select("name, email, phone, entity_name").eq("id", user.id).maybeSingle();
  const initial = {
    contactName: profile?.name || user.name || "",
    contactEmail: profile?.email || user.email || "",
    contactPhone: profile?.phone || "",
    companyName: profile?.entity_name || "",
  };
  return { props: { user, initial } };
}

export default function BorrowerNewDeal({ user, initial }) {
  const router = useRouter();
  return (
    <BorrowerLayout user={user} title="Submit a New Deal">
      <p className="mt-3 text-white/65">Your contact details are filled in from your portal account. The deal will appear in your portal as soon as you submit it.</p>
      <DealForm initial={initial} lockedEmail={initial.contactEmail} onSubmitted={(data) => router.push(`/borrower/deals/${data.id}`)} />
    </BorrowerLayout>
  );
}

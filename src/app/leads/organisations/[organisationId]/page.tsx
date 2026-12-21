import OrganisationDetail from "@/components/leads/OrganisationDetail";

export default async function OrganisationDetailPage({
  params,
}: {
  params: Promise<{ organisationId: string }>;
}) {
  const { organisationId } = await params;
  return <OrganisationDetail organisationId={organisationId} />;
}

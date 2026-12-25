import { LeadForm } from "../../../components/campaigns";
export const metadata = {
  title: "Request information | Newbert",
  robots: { index: false, follow: false },
};
export default async function Join({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <LeadForm token={(await params).token} />;
}

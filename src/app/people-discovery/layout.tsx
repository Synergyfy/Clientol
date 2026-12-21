import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function PeopleDiscoveryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

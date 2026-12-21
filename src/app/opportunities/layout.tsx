import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function OpportunitiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

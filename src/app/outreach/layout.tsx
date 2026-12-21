import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function OutreachLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

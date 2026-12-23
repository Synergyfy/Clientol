import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function AutomationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

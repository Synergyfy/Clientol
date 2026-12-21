import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function DesignSystemLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

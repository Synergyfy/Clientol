import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export const instant = false;

export default function LeadsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

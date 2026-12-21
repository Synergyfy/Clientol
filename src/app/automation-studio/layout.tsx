import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function AutomationStudioLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

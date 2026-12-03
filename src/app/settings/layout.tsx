import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

import type { Metadata } from "next";
import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export const metadata: Metadata = {
  title: "Help & Support · Clientol",
};

export default function HelpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

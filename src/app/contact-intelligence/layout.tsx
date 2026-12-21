import type { Metadata } from "next";
import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export const metadata: Metadata = {
  title: "Contact Intelligence · Clientol",
};

export default function ContactIntelligenceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

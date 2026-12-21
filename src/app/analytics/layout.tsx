import type { Metadata } from "next";
import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export const metadata: Metadata = {
  title: "Analytics · Clientol",
};

export default function AnalyticsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

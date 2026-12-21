import type { Metadata } from "next";
import WorkspaceProvider from "@/components/providers/WorkspaceProvider";

export const metadata: Metadata = {
  title: "Super Admin Console · Clientol",
};

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

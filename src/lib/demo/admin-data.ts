export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  company: string;
  plan: "Starter" | "Growth" | "Scale" | "Trial";
  status: "active" | "trial" | "suspended";
  creditsUsed: number;
  registeredAt: string;
  lastActiveAt: string;
}

export interface AdminWorkspaceRecord {
  id: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  businessType: string;
  country: string;
  membersCount: number;
  plan: string;
  status: "active" | "review_required" | "suspended";
}

export interface AdminSubscriptionRecord {
  id: string;
  workspaceName: string;
  plan: "Starter" | "Growth" | "Scale";
  mrrUsd: number;
  status: "active" | "past_due" | "cancelled";
  nextRenewal: string;
  lastPaymentStatus: "paid" | "failed" | "refunded";
}

export interface AdminCreditLedgerItem {
  id: string;
  workspaceName: string;
  balance: number;
  consumed30d: number;
  monthlyLimit: number;
  anomalyFlag: boolean;
}

export interface AdminDataSourceRecord {
  id: string;
  name: string;
  category: string;
  status: "healthy" | "degraded" | "paused";
  freshness: string;
  enrichments24h: number;
  governance: string;
}

export interface AdminSupportTicket {
  id: string;
  customerName: string;
  workspaceName: string;
  subject: string;
  priority: "high" | "medium" | "low";
  status: "open" | "in_progress" | "resolved";
  assignee: string;
  createdAt: string;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: "All Customers" | "Growth & Scale" | "Internal Staff";
  status: "published" | "draft";
  publishedAt: string | null;
}

export interface AdminAuditLog {
  id: string;
  actor: string;
  action: string;
  target: string;
  category: "security" | "billing" | "governance" | "access";
  timestamp: string;
}

export const ADMIN_DASHBOARD_METRICS = {
  overview: {
    registeredUsers: 2480,
    activeUsers: 1842,
    newRegistrations30d: 314,
    activeSubscriptions: 1126,
    trialAccounts: 294,
    suspendedAccounts: 18,
    totalWorkspaces: 1460,
  },
  revenue: {
    mrrUsd: 18450,
    arrUsd: 221400,
    subscriptionRevenue30d: 19120,
    failedPayments: 14,
    upcomingRenewals7d: 89,
  },
  usage: {
    creditsConsumed: 12840,
    discoveryQueries30d: 48200,
    emailsProcessed30d: 94100,
    automationRuns30d: 11450,
    aiTokensCostUsd: 642,
  },
  systemHealth: [
    { name: "Core API Gateway", status: "Operational", detail: "96.8% availability (illustrative demo)" },
    { name: "PostgreSQL Primary", status: "Simulated / Offline", detail: "Demo mode does not connect to live DB" },
    { name: "Background Workers", status: "Simulated", detail: "Celery/Redis worker status mocked in demo" },
    { name: "SMTP / IMAP Relay Pool", status: "Degraded Watch", detail: "2 customer sender domains flagged for warmup" },
    { name: "External Data Connectors", status: "Operational", detail: "Companies House & EuroB2B connectors nominal" },
    { name: "AI Inference Providers", status: "Operational", detail: "Primary & fallback models reachable (demo)" },
  ],
  recentActivity: [
    { id: "act-1", text: "Northstar Advisory Group upgraded to Growth Plan", time: "14m ago" },
    { id: "act-2", text: "New workspace registered: Meridian Consulting BV", time: "42m ago" },
    { id: "act-3", text: "Payment retry scheduled for Beacon Growth Partners", time: "2h ago" },
    { id: "act-4", text: "Support ticket #SUP-418 opened regarding DKIM setup", time: "3h ago" },
  ],
  alerts: [
    { id: "al-1", severity: "high" as const, title: "14 failed subscription renewals", detail: "Dunning retry window active for Growth tier." },
    { id: "al-2", severity: "medium" as const, title: "2 sender domains above 2.1% bounce threshold", detail: "Outreach monitoring paused automated follow-ups." },
    { id: "al-3", severity: "medium" as const, title: "Unusual credit spike on 1 trial workspace", detail: "480 credits consumed in 2 hours." },
  ],
};

export const ADMIN_INITIAL_USERS: AdminUserRecord[] = [
  {
    id: "usr-adm-01",
    name: "Marcus Sterling",
    email: "marcus@northstaradvisory.io",
    company: "Northstar Advisory Group",
    plan: "Growth",
    status: "active",
    creditsUsed: 1080,
    registeredAt: "2026-01-12",
    lastActiveAt: "2026-12-19",
  },
  {
    id: "usr-adm-02",
    name: "Sofia Lindberg",
    email: "sofia@nordicrevops.se",
    company: "Nordic RevOps AB",
    plan: "Scale",
    status: "active",
    creditsUsed: 3420,
    registeredAt: "2026-02-04",
    lastActiveAt: "2026-12-18",
  },
  {
    id: "usr-adm-03",
    name: "Daniel Osei",
    email: "daniel@beacongrowth.example.com",
    company: "Beacon Growth Partners",
    plan: "Starter",
    status: "suspended",
    creditsUsed: 490,
    registeredAt: "2026-05-19",
    lastActiveAt: "2026-11-30",
  },
  {
    id: "usr-adm-04",
    name: "Clara Novak",
    email: "clara@novakdigital.cz",
    company: "Novak Digital Studio",
    plan: "Trial",
    status: "trial",
    creditsUsed: 185,
    registeredAt: "2026-12-10",
    lastActiveAt: "2026-12-19",
  },
];

export const ADMIN_WORKSPACES: AdminWorkspaceRecord[] = [
  {
    id: "ws-adm-01",
    name: "Northstar Advisory Group",
    ownerName: "Marcus Sterling",
    ownerEmail: "marcus@northstaradvisory.io",
    businessType: "B2B Advisory Agency",
    country: "GB",
    membersCount: 4,
    plan: "Growth",
    status: "active",
  },
  {
    id: "ws-adm-02",
    name: "Nordic RevOps AB",
    ownerName: "Sofia Lindberg",
    ownerEmail: "sofia@nordicrevops.se",
    businessType: "Consulting",
    country: "SE",
    membersCount: 9,
    plan: "Scale",
    status: "active",
  },
  {
    id: "ws-adm-03",
    name: "Beacon Growth Partners",
    ownerName: "Daniel Osei",
    ownerEmail: "daniel@beacongrowth.example.com",
    businessType: "Agency",
    country: "US",
    membersCount: 2,
    plan: "Starter",
    status: "review_required",
  },
];

export const ADMIN_SUBSCRIPTIONS: AdminSubscriptionRecord[] = [
  {
    id: "sub-01",
    workspaceName: "Northstar Advisory Group",
    plan: "Growth",
    mrrUsd: 149,
    status: "active",
    nextRenewal: "2027-01-12",
    lastPaymentStatus: "paid",
  },
  {
    id: "sub-02",
    workspaceName: "Nordic RevOps AB",
    plan: "Scale",
    mrrUsd: 399,
    status: "active",
    nextRenewal: "2027-01-04",
    lastPaymentStatus: "paid",
  },
  {
    id: "sub-03",
    workspaceName: "Beacon Growth Partners",
    plan: "Starter",
    mrrUsd: 49,
    status: "past_due",
    nextRenewal: "2026-12-15",
    lastPaymentStatus: "failed",
  },
];

export const ADMIN_CREDITS: AdminCreditLedgerItem[] = [
  {
    id: "crd-01",
    workspaceName: "Northstar Advisory Group",
    balance: 1420,
    consumed30d: 1080,
    monthlyLimit: 2500,
    anomalyFlag: false,
  },
  {
    id: "crd-02",
    workspaceName: "Nordic RevOps AB",
    balance: 6580,
    consumed30d: 3420,
    monthlyLimit: 10000,
    anomalyFlag: false,
  },
  {
    id: "crd-03",
    workspaceName: "Novak Digital Studio",
    balance: 20,
    consumed30d: 480,
    monthlyLimit: 500,
    anomalyFlag: true,
  },
];

export const ADMIN_DATA_SOURCES: AdminDataSourceRecord[] = [
  {
    id: "ds-01",
    name: "UK Companies House API",
    category: "Official Registry",
    status: "healthy",
    freshness: "< 24 hours",
    enrichments24h: 1420,
    governance: "Open Government Licence v3.0",
  },
  {
    id: "ds-02",
    name: "EuroB2B Licensed Intelligence",
    category: "Licensed B2B Provider",
    status: "healthy",
    freshness: "48 hours",
    enrichments24h: 980,
    governance: "Commercial B2B Licence · EU GDPR compliant",
  },
  {
    id: "ds-03",
    name: "US Corporate Filings Feed",
    category: "Public Registry",
    status: "degraded",
    freshness: "72 hours",
    enrichments24h: 310,
    governance: "Rate-limit throttling active",
  },
];

export const ADMIN_SUPPORT_TICKETS: AdminSupportTicket[] = [
  {
    id: "SUP-418",
    customerName: "Marcus Sterling",
    workspaceName: "Northstar Advisory Group",
    subject: "DKIM verification guidance for secondary outbound domain",
    priority: "medium",
    status: "open",
    assignee: "Elena Vance",
    createdAt: "2026-12-19",
  },
  {
    id: "SUP-417",
    customerName: "Sofia Lindberg",
    workspaceName: "Nordic RevOps AB",
    subject: "Requesting Scale plan seat increase (+5 seats)",
    priority: "low",
    status: "in_progress",
    assignee: "Elena Vance",
    createdAt: "2026-12-18",
  },
  {
    id: "SUP-415",
    customerName: "Daniel Osei",
    workspaceName: "Beacon Growth Partners",
    subject: "Invoice retry after card update",
    priority: "high",
    status: "open",
    assignee: "Unassigned",
    createdAt: "2026-12-17",
  },
];

export const ADMIN_ANNOUNCEMENTS: AdminAnnouncement[] = [
  {
    id: "ann-01",
    title: "EU & DACH Registry Enrichment Update",
    body: "Expanded German Handelsregister and Dutch KVK coverage for Growth and Scale workspaces.",
    audience: "All Customers",
    status: "published",
    publishedAt: "2026-12-15",
  },
  {
    id: "ann-02",
    title: "Scheduled Maintenance Window — EU Worker Cluster",
    body: "Brief 10-minute background queue pause on Sunday 02:00 UTC.",
    audience: "All Customers",
    status: "draft",
    publishedAt: null,
  },
];

export const ADMIN_AUDIT_LOGS: AdminAuditLog[] = [
  {
    id: "aud-01",
    actor: "elena.vance@clientol.io",
    action: "Reviewed sender bounce threshold alert",
    target: "ws-adm-03 (Beacon Growth Partners)",
    category: "governance",
    timestamp: "2026-12-19 14:22 UTC",
  },
  {
    id: "aud-02",
    actor: "elena.vance@clientol.io",
    action: "Issued +500 promotional credits",
    target: "ws-adm-02 (Nordic RevOps AB)",
    category: "billing",
    timestamp: "2026-12-18 11:05 UTC",
  },
  {
    id: "aud-03",
    actor: "system-guard",
    action: "Blocked unauthorized /super-admin access attempt",
    target: "Standard customer session",
    category: "security",
    timestamp: "2026-12-18 09:41 UTC",
  },
];

export type DiscoveryContext =
  | "people"
  | "companies"
  | "signals"
  | "saved_lists"
  | "saved_searches";

export type ResultViewScope = "total" | "net_new" | "saved";

export type SortOption = "relevance" | "score_desc" | "name_asc" | "recent";

export interface PersonRecord {
  id: string;
  name: string;
  initials: string;
  title: string;
  seniority: "C-Level" | "VP-Level" | "Director" | "Founder";
  department: "Engineering" | "Sales & RevOps" | "Marketing" | "Operations" | "Product";
  location: string;
  region: "Europe" | "North America" | "MENA";
  company: string;
  companyLocation: string;
  industry: string;
  employeeRange: "11-50" | "51-100" | "101-500" | "501-1000" | "1000+";
  email: string;
  emailStatus: "Verified" | "Available" | "Unavailable";
  outreachEligible: boolean;
  phone?: string;
  expertise: string[];
  source: string;
  retrievedAt: string;
  prospectScore: number;
  isNetNew: boolean;
}

export interface CompanyRecord {
  id: string;
  name: string;
  domain: string;
  industry: string;
  hqLocation: string;
  region: "Europe" | "North America" | "MENA";
  operatingLocations: string[];
  employeeCount: number;
  employeeRange: "11-50" | "51-100" | "101-500" | "501-1000" | "1000+";
  revenueRange: string;
  companyType: "Private" | "Public" | "Venture-Backed";
  keywords: string[];
  technologies: string[];
  funding: string;
  growthIndicator: string;
  buyingSignalSummary?: string;
  companyScore: number;
  source: string;
  verifiedStatus: "Verified" | "Partial";
  retrievedAt: string;
  isNetNew: boolean;
}

export interface BuyingSignalRecord {
  id: string;
  company: string;
  industry: string;
  geography: "Europe" | "North America" | "MENA";
  signalType:
    | "Hiring Activity"
    | "Project / RFP"
    | "Expansion"
    | "Product Launch"
    | "Funding Event"
    | "Tech Adoption";
  description: string;
  originalSource: string;
  dateObserved: string;
  daysAgo: number;
  relevance: string;
  confidence: "High" | "Medium" | "Low";
  isNetNew: boolean;
}

export interface FilterState {
  searchText: string;
  // People
  seniority: string[];
  department: string[];
  emailStatus: string[];
  // Shared
  region: string[];
  industry: string[];
  employeeRange: string[];
  source: string[];
  // Companies
  companyType: string[];
  technology: string[];
  hasBuyingSignalOnly: boolean;
  // Signals
  signalType: string[];
  confidence: string[];
  observationWindow: string[];
}

export const EMPTY_FILTERS: FilterState = {
  searchText: "",
  seniority: [],
  department: [],
  emailStatus: [],
  region: [],
  industry: [],
  employeeRange: [],
  source: [],
  companyType: [],
  technology: [],
  hasBuyingSignalOnly: false,
  signalType: [],
  confidence: [],
  observationWindow: [],
};

export interface SavedSearch {
  id: string;
  name: string;
  context: "people" | "companies" | "signals";
  filters: FilterState;
  createdAt: string;
}

export interface LeadList {
  id: string;
  name: string;
  description: string;
  itemIds: string[];
  updatedAt: string;
}

// Clearly labelled sample datasets (Client-side prototype data; no external DB search claimed)
export const SAMPLE_PEOPLE: PersonRecord[] = [
  {
    id: "p-1",
    name: "Elena Rostova",
    initials: "ER",
    title: "VP of Engineering & Architecture",
    seniority: "VP-Level",
    department: "Engineering",
    location: "London, UK",
    region: "Europe",
    company: "FinScale Ltd",
    companyLocation: "London, UK",
    industry: "Financial Infrastructure",
    employeeRange: "101-500",
    email: "elena.rostova@finscale.io",
    emailStatus: "Verified",
    outreachEligible: true,
    phone: "+44 20 7946 0912",
    expertise: ["PostgreSQL", "Kafka", "Cloud Architecture"],
    source: "Official Companies House + Licensed Provider",
    retrievedAt: "2025-05-12",
    prospectScore: 96,
    isNetNew: true,
  },
  {
    id: "p-2",
    name: "Marcus Vance",
    initials: "MV",
    title: "Chief Technology Officer",
    seniority: "C-Level",
    department: "Engineering",
    location: "New York, NY",
    region: "North America",
    company: "LinearScale Inc",
    companyLocation: "New York, NY",
    industry: "B2B SaaS",
    employeeRange: "501-1000",
    email: "m.vance@linearscale.io",
    emailStatus: "Verified",
    outreachEligible: true,
    phone: "+1 (212) 555-0182",
    expertise: ["TypeScript", "Distributed Systems", "Kubernetes"],
    source: "Licensed Business Data Provider",
    retrievedAt: "2025-05-11",
    prospectScore: 94,
    isNetNew: true,
  },
  {
    id: "p-3",
    name: "Sophia Lindqvist",
    initials: "SL",
    title: "Head of Cloud & Infrastructure",
    seniority: "Director",
    department: "Operations",
    location: "Stockholm, Sweden",
    region: "Europe",
    company: "NordicPay AB",
    companyLocation: "Stockholm, Sweden",
    industry: "Fintech & Payments",
    employeeRange: "1000+",
    email: "sophia.lindqvist@nordicpay.se",
    emailStatus: "Verified",
    outreachEligible: false, // Demonstrates verified != automatically outreach-eligible
    expertise: ["GCP", "Terraform", "Compliance"],
    source: "Official Business Registry",
    retrievedAt: "2025-05-10",
    prospectScore: 89,
    isNetNew: false,
  },
  {
    id: "p-4",
    name: "Tariq Al-Mansoor",
    initials: "TA",
    title: "VP of Revenue Operations",
    seniority: "VP-Level",
    department: "Sales & RevOps",
    location: "Dubai, UAE",
    region: "MENA",
    company: "GulfPay Technologies",
    companyLocation: "Dubai, UAE",
    industry: "Global Payments",
    employeeRange: "501-1000",
    email: "tariq@gulfpay.ae",
    emailStatus: "Available",
    outreachEligible: true,
    expertise: ["Salesforce", "RevOps", "Pipeline Analytics"],
    source: "Approved Business Directory",
    retrievedAt: "2025-05-09",
    prospectScore: 87,
    isNetNew: true,
  },
  {
    id: "p-5",
    name: "Sarah Jenkins",
    initials: "SJ",
    title: "VP of Sales Development",
    seniority: "VP-Level",
    department: "Sales & RevOps",
    location: "San Francisco, CA",
    region: "North America",
    company: "RampFlow",
    companyLocation: "San Francisco, CA",
    industry: "B2B SaaS",
    employeeRange: "1000+",
    email: "s.jenkins@rampflow.com",
    emailStatus: "Verified",
    outreachEligible: true,
    phone: "+1 (415) 890-2194",
    expertise: ["Outbound Strategy", "HubSpot", "Sales Coaching"],
    source: "Licensed Business Data Provider",
    retrievedAt: "2025-05-12",
    prospectScore: 98,
    isNetNew: true,
  },
  {
    id: "p-6",
    name: "Lukas Weber",
    initials: "LW",
    title: "Founder & Managing Partner",
    seniority: "Founder",
    department: "Operations",
    location: "Berlin, Germany",
    region: "Europe",
    company: "Kestrel Advisory",
    companyLocation: "Berlin, Germany",
    industry: "Management Consulting",
    employeeRange: "51-100",
    email: "lukas@kestrel-advisory.de",
    emailStatus: "Unavailable",
    outreachEligible: false,
    expertise: ["Digital Transformation", "M&A Advisory"],
    source: "Official Handelsregister",
    retrievedAt: "2025-05-08",
    prospectScore: 81,
    isNetNew: true,
  },
];

export const SAMPLE_COMPANIES: CompanyRecord[] = [
  {
    id: "c-1",
    name: "FinScale Ltd",
    domain: "finscale.io",
    industry: "Financial Infrastructure",
    hqLocation: "London, UK",
    region: "Europe",
    operatingLocations: ["London", "Dublin"],
    employeeCount: 340,
    employeeRange: "101-500",
    revenueRange: "$25M–$50M",
    companyType: "Venture-Backed",
    keywords: ["Payments", "API", "Compliance"],
    technologies: ["PostgreSQL", "AWS", "Kafka"],
    funding: "Series B ($38M)",
    growthIndicator: "+24% headcount YoY",
    buyingSignalSummary: "Hiring 3 RevOps roles",
    companyScore: 95,
    source: "UK Companies House",
    verifiedStatus: "Verified",
    retrievedAt: "2025-05-12",
    isNetNew: true,
  },
  {
    id: "c-2",
    name: "Kestrel Advisory",
    domain: "kestrel-advisory.de",
    industry: "Management Consulting",
    hqLocation: "Berlin, Germany",
    region: "Europe",
    operatingLocations: ["Berlin", "Munich"],
    employeeCount: 78,
    employeeRange: "51-100",
    revenueRange: "$10M–$25M",
    companyType: "Private",
    keywords: ["Advisory", "B2B", "Transformation"],
    technologies: ["HubSpot", "Microsoft 365"],
    funding: "Bootstrapped",
    growthIndicator: "+12% headcount YoY",
    companyScore: 84,
    source: "Handelsregister DE",
    verifiedStatus: "Verified",
    retrievedAt: "2025-05-10",
    isNetNew: true,
  },
  {
    id: "c-3",
    name: "Northbridge Logistics",
    domain: "northbridgelogistics.co.uk",
    industry: "Supply Chain & Logistics",
    hqLocation: "Manchester, UK",
    region: "Europe",
    operatingLocations: ["Manchester", "Rotterdam"],
    employeeCount: 92,
    employeeRange: "51-100",
    revenueRange: "$15M–$30M",
    companyType: "Private",
    keywords: ["Fulfilment", "Freight", "EU Expansion"],
    technologies: ["NetSuite", "Salesforce"],
    funding: "Private Equity",
    growthIndicator: "+18% headcount YoY",
    buyingSignalSummary: "Announced EU warehouse expansion",
    companyScore: 91,
    source: "UK Companies House + Press Release",
    verifiedStatus: "Verified",
    retrievedAt: "2025-05-09",
    isNetNew: true,
  },
  {
    id: "c-4",
    name: "LinearScale Inc",
    domain: "linearscale.io",
    industry: "B2B SaaS",
    hqLocation: "New York, NY",
    region: "North America",
    operatingLocations: ["New York", "Toronto"],
    employeeCount: 620,
    employeeRange: "501-1000",
    revenueRange: "$50M–$100M",
    companyType: "Venture-Backed",
    keywords: ["Developer Tools", "Observability"],
    technologies: ["Kubernetes", "Snowflake", "HubSpot"],
    funding: "Series C ($65M)",
    growthIndicator: "+31% headcount YoY",
    buyingSignalSummary: "Launched enterprise self-serve tier",
    companyScore: 93,
    source: "SEC Form D + Licensed Provider",
    verifiedStatus: "Verified",
    retrievedAt: "2025-05-11",
    isNetNew: false,
  },
  {
    id: "c-5",
    name: "Helios Cloud Systems",
    domain: "helioscloud.com",
    industry: "Cloud Infrastructure",
    hqLocation: "Austin, TX",
    region: "North America",
    operatingLocations: ["Austin", "London"],
    employeeCount: 210,
    employeeRange: "101-500",
    revenueRange: "$20M–$40M",
    companyType: "Venture-Backed",
    keywords: ["Cloud", "Analytics", "Security"],
    technologies: ["AWS", "Terraform", "Salesforce"],
    funding: "Series B ($24M)",
    growthIndicator: "+19% headcount YoY",
    buyingSignalSummary: "Published RFP for outbound analytics",
    companyScore: 90,
    source: "Public Tender Registry",
    verifiedStatus: "Verified",
    retrievedAt: "2025-05-07",
    isNetNew: true,
  },
];

export const SAMPLE_SIGNALS: BuyingSignalRecord[] = [
  {
    id: "s-1",
    company: "FinScale Ltd",
    industry: "Financial Infrastructure",
    geography: "Europe",
    signalType: "Hiring Activity",
    description: "Published 3 open roles for Revenue Operations and CRM Architecture in London.",
    originalSource: "FinScale Official Careers Page",
    dateObserved: "2025-05-10",
    daysAgo: 2,
    relevance: "Indicates active investment in outbound & RevOps tooling.",
    confidence: "High",
    isNetNew: true,
  },
  {
    id: "s-2",
    company: "Northbridge Logistics",
    industry: "Supply Chain & Logistics",
    geography: "Europe",
    signalType: "Expansion",
    description: "Announced opening of new Rotterdam distribution hub and EU commercial team.",
    originalSource: "Official Company Press Release",
    dateObserved: "2025-05-08",
    daysAgo: 4,
    relevance: "Regional expansion often triggers B2B vendor & agency procurement.",
    confidence: "Medium",
    isNetNew: true,
  },
  {
    id: "s-3",
    company: "Helios Cloud Systems",
    industry: "Cloud Infrastructure",
    geography: "North America",
    signalType: "Project / RFP",
    description: "Issued public vendor brief for B2B pipeline attribution & analytics partner.",
    originalSource: "Public Tender Registry",
    dateObserved: "2025-05-07",
    daysAgo: 5,
    relevance: "Explicit project requirement matching analytics & consulting services.",
    confidence: "High",
    isNetNew: true,
  },
  {
    id: "s-4",
    company: "LinearScale Inc",
    industry: "B2B SaaS",
    geography: "North America",
    signalType: "Product Launch",
    description: "Launched enterprise compliance tier requiring mid-market go-to-market push.",
    originalSource: "Official Product Changelog",
    dateObserved: "2025-05-03",
    daysAgo: 9,
    relevance: "New product line typically increases demand generation spend.",
    confidence: "Medium",
    isNetNew: false,
  },
];

export const INITIAL_SAVED_SEARCHES: SavedSearch[] = [
  {
    id: "ss-1",
    name: "Europe Mid-Market (51–100 Employees)",
    context: "companies",
    filters: {
      ...EMPTY_FILTERS,
      region: ["Europe"],
      employeeRange: ["51-100"],
    },
    createdAt: "2025-05-10",
  },
  {
    id: "ss-2",
    name: "Verified VP & C-Level (NA & Europe)",
    context: "people",
    filters: {
      ...EMPTY_FILTERS,
      seniority: ["C-Level", "VP-Level"],
      emailStatus: ["Verified"],
      region: ["Europe", "North America"],
    },
    createdAt: "2025-05-08",
  },
];

export const INITIAL_LEAD_LISTS: LeadList[] = [
  {
    id: "list-1",
    name: "EMEA Fintech Decision-Makers",
    description: "Qualified VP/C-Level contacts in UK & EU fintech",
    itemIds: ["p-1", "p-3", "c-1"],
    updatedAt: "2025-05-12",
  },
  {
    id: "list-2",
    name: "Q2 Expansion Targets",
    description: "Companies showing expansion or hiring signals",
    itemIds: ["c-3", "s-2"],
    updatedAt: "2025-05-09",
  },
];

export function countActiveFilters(
  filters: FilterState,
  context: DiscoveryContext
): number {
  let count = 0;
  if (filters.region.length) count += filters.region.length;
  if (filters.industry.length) count += filters.industry.length;

  if (context === "people") {
    count +=
      filters.seniority.length +
      filters.department.length +
      filters.emailStatus.length +
      filters.employeeRange.length +
      filters.source.length;
  } else if (context === "companies") {
    count +=
      filters.employeeRange.length +
      filters.companyType.length +
      filters.technology.length +
      filters.source.length +
      (filters.hasBuyingSignalOnly ? 1 : 0);
  } else if (context === "signals") {
    count +=
      filters.signalType.length +
      filters.confidence.length +
      filters.observationWindow.length;
  }
  return count;
}

export function filterPeople(
  people: PersonRecord[],
  filters: FilterState,
  excludedIds: string[],
  savedIds: string[],
  scope: ResultViewScope,
  sortBy: SortOption
): PersonRecord[] {
  const q = filters.searchText.trim().toLowerCase();
  const filtered = people.filter((p) => {
    if (excludedIds.includes(p.id)) return false;
    if (scope === "net_new" && !p.isNetNew) return false;
    if (scope === "saved" && !savedIds.includes(p.id)) return false;

    if (q) {
      const hay = `${p.name} ${p.title} ${p.company} ${p.industry} ${p.location} ${p.expertise.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.seniority.length && !filters.seniority.includes(p.seniority)) return false;
    if (filters.department.length && !filters.department.includes(p.department)) return false;
    if (filters.region.length && !filters.region.includes(p.region)) return false;
    if (filters.industry.length && !filters.industry.includes(p.industry)) return false;
    if (filters.employeeRange.length && !filters.employeeRange.includes(p.employeeRange)) return false;
    if (filters.emailStatus.length && !filters.emailStatus.includes(p.emailStatus)) return false;
    if (filters.source.length && !filters.source.some((s) => p.source.includes(s))) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "score_desc" || sortBy === "relevance") return b.prospectScore - a.prospectScore;
    if (sortBy === "name_asc") return a.name.localeCompare(b.name);
    if (sortBy === "recent") return b.retrievedAt.localeCompare(a.retrievedAt);
    return 0;
  });
}

export function filterCompanies(
  companies: CompanyRecord[],
  filters: FilterState,
  excludedIds: string[],
  savedIds: string[],
  scope: ResultViewScope,
  sortBy: SortOption
): CompanyRecord[] {
  const q = filters.searchText.trim().toLowerCase();
  const filtered = companies.filter((c) => {
    if (excludedIds.includes(c.id)) return false;
    if (scope === "net_new" && !c.isNetNew) return false;
    if (scope === "saved" && !savedIds.includes(c.id)) return false;

    if (q) {
      const hay = `${c.name} ${c.domain} ${c.industry} ${c.hqLocation} ${c.keywords.join(" ")} ${c.technologies.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.region.length && !filters.region.includes(c.region)) return false;
    if (filters.industry.length && !filters.industry.includes(c.industry)) return false;
    if (filters.employeeRange.length && !filters.employeeRange.includes(c.employeeRange)) return false;
    if (filters.companyType.length && !filters.companyType.includes(c.companyType)) return false;
    if (filters.technology.length && !filters.technology.some((t) => c.technologies.includes(t))) return false;
    if (filters.hasBuyingSignalOnly && !c.buyingSignalSummary) return false;
    if (filters.source.length && !filters.source.some((s) => c.source.includes(s))) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "score_desc" || sortBy === "relevance") return b.companyScore - a.companyScore;
    if (sortBy === "name_asc") return a.name.localeCompare(b.name);
    if (sortBy === "recent") return b.retrievedAt.localeCompare(a.retrievedAt);
    return 0;
  });
}

export function filterSignals(
  signals: BuyingSignalRecord[],
  filters: FilterState,
  excludedIds: string[],
  savedIds: string[],
  scope: ResultViewScope,
  sortBy: SortOption
): BuyingSignalRecord[] {
  const q = filters.searchText.trim().toLowerCase();
  const filtered = signals.filter((s) => {
    if (excludedIds.includes(s.id)) return false;
    if (scope === "net_new" && !s.isNetNew) return false;
    if (scope === "saved" && !savedIds.includes(s.id)) return false;

    if (q) {
      const hay = `${s.company} ${s.signalType} ${s.description} ${s.originalSource} ${s.industry}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.signalType.length && !filters.signalType.includes(s.signalType)) return false;
    if (filters.region.length && !filters.region.includes(s.geography)) return false;
    if (filters.industry.length && !filters.industry.includes(s.industry)) return false;
    if (filters.confidence.length && !filters.confidence.includes(s.confidence)) return false;
    if (filters.observationWindow.length) {
      const match7 = filters.observationWindow.includes("Last 7 days") && s.daysAgo <= 7;
      const match30 = filters.observationWindow.includes("Last 30 days") && s.daysAgo <= 30;
      if (!match7 && !match30) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "recent" || sortBy === "relevance") return a.daysAgo - b.daysAgo;
    if (sortBy === "name_asc") return a.company.localeCompare(b.company);
    return 0;
  });
}

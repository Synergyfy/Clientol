import type { Contact, Organisation, OrganisationType } from "@/lib/intelligence-types";
import type { DiscoveryContactDetails } from "@/lib/discovery-types";

export {
  DEMO_DISCOVERY_SOURCE_ID,
  DEMO_DISCOVERY_SOURCE_NAME,
  DEMO_DISCOVERY_UNLOCK_COST,
} from "./platform-u2-constants";

export interface DemoDiscoveryContactPreview {
  full_name: string;
  first_name: string;
  last_name: string;
  job_title: string;
  email: string;
  phone: string;
}

export interface DemoDiscoveryProspect {
  id: string;
  name: string;
  trading_name: string;
  website_url: string;
  description: string;
  industry: string;
  sub_industry: string;
  country: string;
  region: string;
  city: string;
  address: string;
  company_size_range: string;
  employee_count: number;
  revenue_range: string;
  organisation_type: OrganisationType;
  registration_authority: string;
  registration_number: string;
  registration_jurisdiction: string;
  registration_status: string;
  legal_form: string;
  lei: string | null;
  linkedin_url: string | null;
  contact: DemoDiscoveryContactPreview;
}

export const DEMO_DISCOVERY_PROSPECTS: DemoDiscoveryProspect[] = [
  {
    id: "disc-prospect-001",
    name: "Thames Ledger Systems Ltd",
    trading_name: "Thames Ledger",
    website_url: "https://thamesledger.example.com",
    description:
      "Treasury reconciliation and payment operations software for growing UK financial services firms.",
    industry: "Financial Technology",
    sub_industry: "Treasury Operations",
    country: "GB",
    region: "London",
    city: "London",
    address: "18 Finsbury Circus, London EC2M 7EB",
    company_size_range: "51-200",
    employee_count: 96,
    revenue_range: "$10M-$50M",
    organisation_type: "sme",
    registration_authority: "Companies House",
    registration_number: "14382790",
    registration_jurisdiction: "GB",
    registration_status: "Active",
    legal_form: "Private Limited Company",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Eleanor Whitfield",
      first_name: "Eleanor",
      last_name: "Whitfield",
      job_title: "VP Revenue Operations",
      email: "eleanor.whitfield@thamesledger.example.com",
      phone: "+44 20 7946 0421",
    },
  },
  {
    id: "disc-prospect-002",
    name: "Rheinwerk Payments GmbH",
    trading_name: "Rheinwerk Payments",
    website_url: "https://rheinwerk-payments.example.de",
    description:
      "Cross-border payment orchestration for mid-market manufacturers and logistics groups in DACH.",
    industry: "Financial Technology",
    sub_industry: "Payments Infrastructure",
    country: "DE",
    region: "Bavaria",
    city: "Munich",
    address: "Leopoldstrasse 44, 80802 Munich",
    company_size_range: "201-500",
    employee_count: 238,
    revenue_range: "$25M-$75M",
    organisation_type: "sme",
    registration_authority: "Handelsregister",
    registration_number: "HRB 284519",
    registration_jurisdiction: "DE",
    registration_status: "Active",
    legal_form: "GmbH",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Jonas Keller",
      first_name: "Jonas",
      last_name: "Keller",
      job_title: "Head of Commercial Sales",
      email: "jonas.keller@rheinwerk-payments.example.de",
      phone: "+49 89 5550 2184",
    },
  },
  {
    id: "disc-prospect-003",
    name: "Lowlands Commerce Cloud B.V.",
    trading_name: "Lowlands Commerce",
    website_url: "https://lowlandscommerce.example.nl",
    description:
      "B2B ordering and subscription billing software for wholesale distributors across Benelux.",
    industry: "B2B SaaS",
    sub_industry: "Commerce & Billing",
    country: "NL",
    region: "North Holland",
    city: "Amsterdam",
    address: "Herengracht 420, 1017 BZ Amsterdam",
    company_size_range: "51-200",
    employee_count: 84,
    revenue_range: "$5M-$10M",
    organisation_type: "startup",
    registration_authority: "KVK",
    registration_number: "KVK-87451220",
    registration_jurisdiction: "NL",
    registration_status: "Active",
    legal_form: "B.V.",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Sanne de Vries",
      first_name: "Sanne",
      last_name: "de Vries",
      job_title: "Chief Revenue Officer",
      email: "sanne.de.vries@lowlandscommerce.example.nl",
      phone: "+31 20 555 0147",
    },
  },
  {
    id: "disc-prospect-004",
    name: "Atlantic Fleet Analytics Ltd",
    trading_name: "Atlantic Fleet",
    website_url: "https://atlanticfleet.example.ie",
    description:
      "Fleet utilisation and route profitability analytics for logistics and distribution operators.",
    industry: "B2B SaaS",
    sub_industry: "Logistics Analytics",
    country: "IE",
    region: "Leinster",
    city: "Dublin",
    address: "12 Grand Canal Quay, Dublin 2",
    company_size_range: "51-200",
    employee_count: 67,
    revenue_range: "$5M-$10M",
    organisation_type: "startup",
    registration_authority: "CRO Ireland",
    registration_number: "IE-702941",
    registration_jurisdiction: "IE",
    registration_status: "Active",
    legal_form: "Limited",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Cian Murphy",
      first_name: "Cian",
      last_name: "Murphy",
      job_title: "VP Operations",
      email: "cian.murphy@atlanticfleet.example.ie",
      phone: "+353 1 555 0168",
    },
  },
  {
    id: "disc-prospect-005",
    name: "Bavaria Vision Robotics GmbH",
    trading_name: "Bavaria Vision",
    website_url: "https://bavariavision.example.de",
    description:
      "Vision-guided warehouse robotics and predictive maintenance software for European logistics hubs.",
    industry: "Industrial Robotics",
    sub_industry: "Warehouse Automation",
    country: "DE",
    region: "Bavaria",
    city: "Nuremberg",
    address: "Bahnhofstrasse 21, 90402 Nuremberg",
    company_size_range: "201-500",
    employee_count: 312,
    revenue_range: "$25M-$75M",
    organisation_type: "sme",
    registration_authority: "Handelsregister",
    registration_number: "HRB 261940",
    registration_jurisdiction: "DE",
    registration_status: "Active",
    legal_form: "GmbH",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Lena Hoffmann",
      first_name: "Lena",
      last_name: "Hoffmann",
      job_title: "Director of Commercial Operations",
      email: "lena.hoffmann@bavariavision.example.de",
      phone: "+49 911 5550 3172",
    },
  },
  {
    id: "disc-prospect-006",
    name: "Severn Treasury Technologies Ltd",
    trading_name: "Severn Treasury",
    website_url: "https://severntreasury.example.co.uk",
    description:
      "Cash-flow forecasting and treasury controls for multi-entity UK technology businesses.",
    industry: "Financial Technology",
    sub_industry: "Treasury Controls",
    country: "GB",
    region: "South West England",
    city: "Bristol",
    address: "5 Queen Square, Bristol BS1 4JQ",
    company_size_range: "201-500",
    employee_count: 284,
    revenue_range: "$25M-$75M",
    organisation_type: "sme",
    registration_authority: "Companies House",
    registration_number: "11930482",
    registration_jurisdiction: "GB",
    registration_status: "Active",
    legal_form: "Private Limited Company",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Owen Pritchard",
      first_name: "Owen",
      last_name: "Pritchard",
      job_title: "Head of Revenue",
      email: "owen.pritchard@severntreasury.example.co.uk",
      phone: "+44 117 555 0193",
    },
  },
  {
    id: "disc-prospect-007",
    name: "Nordic Ledger Cloud AB",
    trading_name: "Nordic Ledger",
    website_url: "https://nordicledger.example.se",
    description:
      "Cloud accounting automation for Nordic professional services firms.",
    industry: "Financial Technology",
    sub_industry: "Accounting Automation",
    country: "SE",
    region: "Stockholm",
    city: "Stockholm",
    address: "Kungsgatan 32, 111 35 Stockholm",
    company_size_range: "51-200",
    employee_count: 112,
    revenue_range: "$10M-$50M",
    organisation_type: "sme",
    registration_authority: "Bolagsverket",
    registration_number: "SE-559214-8821",
    registration_jurisdiction: "SE",
    registration_status: "Active",
    legal_form: "Aktiebolag",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Erik Lindholm",
      first_name: "Erik",
      last_name: "Lindholm",
      job_title: "Chief Commercial Officer",
      email: "erik.lindholm@nordicledger.example.se",
      phone: "+46 8 555 0124",
    },
  },
  {
    id: "disc-prospect-008",
    name: "Cork Freight Software Ltd",
    trading_name: "Cork Freight",
    website_url: "https://corkfreight.example.ie",
    description:
      "Freight forwarder customer portal and shipment tracking software for Irish exporters.",
    industry: "Supply Chain & Logistics",
    sub_industry: "Freight Visibility",
    country: "IE",
    region: "Munster",
    city: "Cork",
    address: "1 Lapp's Quay, Cork T12 RX40",
    company_size_range: "51-200",
    employee_count: 58,
    revenue_range: "$5M-$10M",
    organisation_type: "startup",
    registration_authority: "CRO Ireland",
    registration_number: "IE-688214",
    registration_jurisdiction: "IE",
    registration_status: "Active",
    legal_form: "Limited",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Aoife Byrne",
      first_name: "Aoife",
      last_name: "Byrne",
      job_title: "Head of Growth",
      email: "aoife.byrne@corkfreight.example.ie",
      phone: "+353 21 555 0176",
    },
  },
];

export function demoProspectToOrganisation(
  prospect: DemoDiscoveryProspect,
  timestamp: string
): Organisation {
  return {
    id: prospect.id,
    name: prospect.name,
    trading_name: prospect.trading_name,
    website_url: prospect.website_url,
    normalized_domain: prospect.website_url
      .replace(/^https?:\/\//, "")
      .replace(/\/$/, ""),
    description: prospect.description,
    industry: prospect.industry,
    sub_industry: prospect.sub_industry,
    organisation_type: prospect.organisation_type,
    country: prospect.country,
    region: prospect.region,
    city: prospect.city,
    address: prospect.address,
    company_size_range: prospect.company_size_range,
    employee_count: prospect.employee_count,
    revenue_range: prospect.revenue_range,
    phone: null,
    email: null,
    linkedin_url: prospect.linkedin_url,
    lei: prospect.lei,
    registration_authority: prospect.registration_authority,
    registration_number: prospect.registration_number,
    registration_jurisdiction: prospect.registration_jurisdiction,
    registration_status: prospect.registration_status,
    legal_form: prospect.legal_form,
    organisation_status: "active",
    legal_entity_status: "active",
    first_observed_at: timestamp,
    last_observed_at: timestamp,
    archived_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

export function demoProspectToContact(
  prospect: DemoDiscoveryProspect,
  timestamp: string,
  unlocked: DiscoveryContactDetails
): Contact {
  const nameParts = unlocked.full_name.trim().split(/\s+/);
  const firstName = nameParts[0] ?? null;
  const lastName = nameParts.slice(1).join(" ") || null;
  return {
    id: `cnt-${prospect.id}`,
    first_name: firstName,
    last_name: lastName,
    full_name: unlocked.full_name,
    normalized_name: unlocked.full_name.toLowerCase(),
    title: unlocked.job_title,
    job_title: unlocked.job_title,
    department: null,
    seniority: null,
    email: unlocked.email,
    email_verification_status: "unverified",
    phone: unlocked.phone,
    profile_url: null,
    country: prospect.country,
    region: prospect.region,
    city: prospect.city,
    professional_status: "active",
    current_employment: {
      organisation_id: prospect.id,
      organisation_name: prospect.name,
      job_title: unlocked.job_title,
      department: null,
      seniority: null,
      employment_status: "current",
      start_date: null,
    },
    first_observed_at: timestamp,
    last_observed_at: timestamp,
    archived_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

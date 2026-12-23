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
    name: "Reading Roasters Coffee House Ltd",
    trading_name: "Reading Roasters",
    website_url: "https://readingroasters.example.com",
    description:
      "Independent coffee house and bakery preparing a second location and a refreshed menu, packaging and social media look.",
    industry: "Hospitality",
    sub_industry: "Coffee Shops & Bakeries",
    country: "GB",
    region: "Berkshire",
    city: "Reading",
    address: "14 Market Place, Reading RG1 2EG",
    company_size_range: "11-50",
    employee_count: 32,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "Companies House",
    registration_number: "14820517",
    registration_jurisdiction: "GB",
    registration_status: "Active",
    legal_form: "Private Limited Company",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Chloe Bennett",
      first_name: "Chloe",
      last_name: "Bennett",
      job_title: "Owner",
      email: "chloe.bennett@readingroasters.example.com",
      phone: "+44 118 555 0142",
    },
  },
  {
    id: "disc-prospect-002",
    name: "Elm & Ash Interiors Ltd",
    trading_name: "Elm & Ash",
    website_url: "https://elmandash.example.co.uk",
    description:
      "Boutique interior design studio looking for a refined logo refresh and matching proposal and brochure templates.",
    industry: "Professional Services",
    sub_industry: "Interior Design",
    country: "GB",
    region: "South West England",
    city: "Bristol",
    address: "9 Park Street, Bristol BS1 5NF",
    company_size_range: "11-50",
    employee_count: 24,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "Companies House",
    registration_number: "13987442",
    registration_jurisdiction: "GB",
    registration_status: "Active",
    legal_form: "Private Limited Company",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Daniel Hughes",
      first_name: "Daniel",
      last_name: "Hughes",
      job_title: "Founder",
      email: "daniel.hughes@elmandash.example.co.uk",
      phone: "+44 117 555 0164",
    },
  },
  {
    id: "disc-prospect-003",
    name: "Kranz & Co. Bäckerei GmbH",
    trading_name: "Kranz & Co.",
    website_url: "https://kranz-baeckerei.example.de",
    description:
      "Family bakery opening a third Berlin store and needing packaging, signage, menu and social media design.",
    industry: "Food & Beverage",
    sub_industry: "Bakery",
    country: "DE",
    region: "Berlin",
    city: "Berlin",
    address: "Torstrasse 118, 10119 Berlin",
    company_size_range: "11-50",
    employee_count: 45,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "Handelsregister",
    registration_number: "HRB 238114",
    registration_jurisdiction: "DE",
    registration_status: "Active",
    legal_form: "GmbH",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Lukas Kranz",
      first_name: "Lukas",
      last_name: "Kranz",
      job_title: "Managing Director",
      email: "lukas.kranz@kranz-baeckerei.example.de",
      phone: "+49 30 5550 2184",
    },
  },
  {
    id: "disc-prospect-004",
    name: "Atelier Verte SAS",
    trading_name: "Atelier Verte",
    website_url: "https://atelierverte.example.fr",
    description:
      "Sustainable fashion label launching a new collection and looking for lookbook layout and campaign graphics.",
    industry: "Retail & E-commerce",
    sub_industry: "Sustainable Fashion",
    country: "FR",
    region: "Auvergne-Rhône-Alpes",
    city: "Lyon",
    address: "27 Rue du Président Édouard Herriot, 69001 Lyon",
    company_size_range: "11-50",
    employee_count: 28,
    revenue_range: "$1M-$5M",
    organisation_type: "startup",
    registration_authority: "Registre du Commerce et des Sociétés",
    registration_number: "RCS 914 205 872",
    registration_jurisdiction: "FR",
    registration_status: "Active",
    legal_form: "SAS",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Camille Laurent",
      first_name: "Camille",
      last_name: "Laurent",
      job_title: "Founder",
      email: "camille.laurent@atelierverte.example.fr",
      phone: "+33 4 72 55 0118",
    },
  },
  {
    id: "disc-prospect-005",
    name: "Brightline Dental Studio Ltd",
    trading_name: "Brightline Dental",
    website_url: "https://brightlinedental.example.co.uk",
    description:
      "Private dental practice opening a second clinic and refreshing patient brochures, signage and social media templates.",
    industry: "Health & Wellness",
    sub_industry: "Dental Practice",
    country: "GB",
    region: "Greater Manchester",
    city: "Manchester",
    address: "41 King Street, Manchester M2 7AT",
    company_size_range: "11-50",
    employee_count: 38,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "Companies House",
    registration_number: "13260984",
    registration_jurisdiction: "GB",
    registration_status: "Active",
    legal_form: "Private Limited Company",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Priya Shah",
      first_name: "Priya",
      last_name: "Shah",
      job_title: "Practice Owner",
      email: "priya.shah@brightlinedental.example.co.uk",
      phone: "+44 161 555 0196",
    },
  },
  {
    id: "disc-prospect-006",
    name: "Hudson & Harlow Realty LLC",
    trading_name: "Hudson & Harlow",
    website_url: "https://hudsonharlow.example.com",
    description:
      "Independent residential real estate brokerage refreshing its brand and creating property marketing and social templates.",
    industry: "Real Estate",
    sub_industry: "Residential Brokerage",
    country: "US",
    region: "New York",
    city: "New York",
    address: "88 Hudson Street, New York, NY 10013",
    company_size_range: "51-200",
    employee_count: 85,
    revenue_range: "$5M-$10M",
    organisation_type: "sme",
    registration_authority: "New York Department of State",
    registration_number: "NY-1049281",
    registration_jurisdiction: "US-NY",
    registration_status: "Active",
    legal_form: "LLC",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Olivia Grant",
      first_name: "Olivia",
      last_name: "Grant",
      job_title: "Marketing Director",
      email: "olivia.grant@hudsonharlow.example.com",
      phone: "+1 212 555 0148",
    },
  },
  {
    id: "disc-prospect-007",
    name: "Maple & Moss Wellness Inc.",
    trading_name: "Maple & Moss",
    website_url: "https://mapleandmoss.example.ca",
    description:
      "Wellness studio launching a new membership programme and looking for a calm visual identity and social media kit.",
    industry: "Health & Wellness",
    sub_industry: "Wellness Studio",
    country: "CA",
    region: "Ontario",
    city: "Toronto",
    address: "120 Ossington Avenue, Toronto, ON M6J 2Z5",
    company_size_range: "11-50",
    employee_count: 22,
    revenue_range: "$1M-$5M",
    organisation_type: "startup",
    registration_authority: "Corporations Canada",
    registration_number: "CA-1194820",
    registration_jurisdiction: "CA",
    registration_status: "Active",
    legal_form: "Corporation",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Emma Wilson",
      first_name: "Emma",
      last_name: "Wilson",
      job_title: "Owner",
      email: "emma.wilson@mapleandmoss.example.ca",
      phone: "+1 416 555 0137",
    },
  },
  {
    id: "disc-prospect-008",
    name: "Saffron Table Catering Ltd",
    trading_name: "Saffron Table",
    website_url: "https://saffrontable.example.ie",
    description:
      "Event catering company preparing a new season menu and needing menu design, packaging labels and event brochures.",
    industry: "Food & Beverage",
    sub_industry: "Event Catering",
    country: "IE",
    region: "Leinster",
    city: "Dublin",
    address: "6 Camden Row, Dublin 8",
    company_size_range: "11-50",
    employee_count: 34,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "CRO Ireland",
    registration_number: "IE-718492",
    registration_jurisdiction: "IE",
    registration_status: "Active",
    legal_form: "Limited",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Niamh O'Connor",
      first_name: "Niamh",
      last_name: "O'Connor",
      job_title: "Founder",
      email: "niamh.oconnor@saffrontable.example.ie",
      phone: "+353 1 555 0193",
    },
  },
  {
    id: "disc-prospect-009",
    name: "Velo City Cycles B.V.",
    trading_name: "Velo City Cycles",
    website_url: "https://velocitycycles.example.nl",
    description:
      "Specialty cycling retailer expanding its online store and looking for campaign graphics, packaging and social templates.",
    industry: "Retail & E-commerce",
    sub_industry: "Specialty Cycling",
    country: "NL",
    region: "North Holland",
    city: "Amsterdam",
    address: "Haarlemmerstraat 76, 1013 ES Amsterdam",
    company_size_range: "11-50",
    employee_count: 26,
    revenue_range: "$1M-$5M",
    organisation_type: "sme",
    registration_authority: "KVK",
    registration_number: "KVK-82910452",
    registration_jurisdiction: "NL",
    registration_status: "Active",
    legal_form: "B.V.",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Sanne Bakker",
      first_name: "Sanne",
      last_name: "Bakker",
      job_title: "Owner",
      email: "sanne.bakker@velocitycycles.example.nl",
      phone: "+31 20 555 0172",
    },
  },
  {
    id: "disc-prospect-010",
    name: "Luma Skin Studio LLC",
    trading_name: "Luma Skin Studio",
    website_url: "https://lumaskin.example.com",
    description:
      "Skincare studio launching a product line and needing packaging labels, launch graphics and social media templates.",
    industry: "Health & Wellness",
    sub_industry: "Beauty & Skincare",
    country: "US",
    region: "California",
    city: "Los Angeles",
    address: "742 North La Cienega Boulevard, Los Angeles, CA 90069",
    company_size_range: "11-50",
    employee_count: 18,
    revenue_range: "$1M-$5M",
    organisation_type: "startup",
    registration_authority: "California Secretary of State",
    registration_number: "CA-4829104",
    registration_jurisdiction: "US-CA",
    registration_status: "Active",
    legal_form: "LLC",
    lei: null,
    linkedin_url: null,
    contact: {
      full_name: "Ava Martinez",
      first_name: "Ava",
      last_name: "Martinez",
      job_title: "Founder",
      email: "ava.martinez@lumaskin.example.com",
      phone: "+1 310 555 0126",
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

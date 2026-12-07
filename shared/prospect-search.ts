export const prospectCriteria = [
  ["role", "Job title or role", 100],
  ["sector", "Industry", 100],
  ["geography", "Geography", 100],
  ["companySize", "Company size", 60],
  ["buyingSignal", "Buying signal", 100],
  ["exclusions", "Exclude", 100],
] as const;

export type ProspectCriterion = typeof prospectCriteria[number][0];
export interface ProspectEvidence {
  url: string;
  title: string;
  excerpt: string;
}
export interface PublicProspect {
  name: string;
  title: string;
  company: string;
  profileUrl: string;
  email: string;
  evidence: ProspectEvidence[];
  checks: { criterion: ProspectCriterion; status: "match" | "conflict" | "unknown"; quote: string; url: string }[];
  fit: "match" | "conflict" | "unknown";
}
export interface ProspectSearchResult {
  observedAt: string;
  candidates: PublicProspect[];
  sources: ProspectEvidence[];
}

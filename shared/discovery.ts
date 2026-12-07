import { z } from "zod";

export const discoveryCriteria = z.object({
  role: z.string().trim().min(1).max(100),
  sector: z.string().trim().max(100),
  geography: z.string().trim().max(100),
  companySize: z.string().trim().max(60),
  buyingSignal: z.string().trim().max(100),
  exclusions: z.string().trim().max(100),
}).strict();

export const discoveryInput = z.object({
  criteria: discoveryCriteria,
  urls: z.array(z.url().max(450)).max(6),
  useIndex: z.boolean(),
  includeLinkedIn: z.boolean(),
}).strict().refine(input => input.useIndex || input.urls.length > 0, "Choose public search or add a public website.");

const key = z.string().min(1).max(150);
const evidenceUrl = z.url().max(450).refine(url => url.startsWith("https://"));
export const discoveryCandidate = z.object({
  name: z.string().min(1).max(100),
  title: z.string().max(150),
  company: z.string().max(150),
  profileUrl: z.union([z.literal(""), evidenceUrl]),
  email: z.union([z.literal(""), z.email().max(254)]),
  fit: z.enum(["match", "unknown", "conflict"]),
  evidence: z.array(z.object({ url: evidenceUrl, title: z.string().max(180), excerpt: z.string().max(1600) })).min(1).max(7),
  checks: z.array(z.object({
    criterion: discoveryCriteria.keyof(),
    status: z.enum(["match", "unknown", "conflict"]),
    quote: z.string().max(220),
    url: z.union([z.literal(""), evidenceUrl]),
  })).max(6),
}).strict();

const ownership = { companyId: key.optional() };
export const discoveryList = z.object({
  ...ownership, id: key, name: z.string().trim().min(2).max(100), input: discoveryInput, createdAt: z.iso.datetime(),
}).strict();
export const discoveryEntry = discoveryCandidate.extend({
  ...ownership, id: key, listId: key, observedAt: z.iso.datetime(),
});
export type DiscoveryInput = z.infer<typeof discoveryInput>;
export type DiscoveryCandidate = z.infer<typeof discoveryCandidate>;
export type DiscoveryList = z.infer<typeof discoveryList>;
export type DiscoveryEntry = z.infer<typeof discoveryEntry>;
export type DiscoveryBatch = {
  id: string;
  observedAt: string;
  candidates: DiscoveryCandidate[];
  sourcesRead: number;
  issues: { url: string; message: string }[];
};

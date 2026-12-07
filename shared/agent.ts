import { z } from "zod";

const line = (limit: number) => z.string().trim().max(limit);
export const agentBrief = z.object({
  campaignId: line(100).min(1),
  sectors: line(300).min(1),
  geography: line(200).min(1),
  companySize: line(100),
  exclusions: line(300),
  sources: z.array(z.url().max(500)).min(1).max(2),
}).strict();

export const agentEvidence = z.object({
  url: z.url().max(500),
  observedAt: z.iso.datetime(),
  title: line(240),
  summary: line(1200),
  emails: z.array(z.email().max(254)).max(5),
  fit: z.enum(["fit", "not_fit", "needs_research"]),
  score: z.number().int().min(0).max(100),
  quote: line(350),
});

export const agentRun = z.object({
  id: z.string().uuid(),
  actorId: z.string().min(1),
  companyId: z.string().min(1).optional(),
  brief: agentBrief,
  campaignName: line(200),
  campaignRevision: z.string().length(64),
  service: line(1200),
  createdAt: z.iso.datetime(),
  approvedAt: z.iso.datetime(),
  status: z.enum(["queued", "running", "ready", "paused", "cancelled"]),
  model: line(200).optional(),
  evidence: z.array(agentEvidence).max(2),
  detail: line(500),
  crm: z.object({
    operationId: z.string().uuid(),
    approvalVersion: z.string().length(64),
    approvedAt: z.iso.datetime(),
    leadIds: z.array(z.string()).min(1).max(2),
  }).optional(),
  draft: z.object({
    operationId: z.string().uuid(),
    approvedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    mailbox: z.email().max(254),
    recipient: z.email().max(254),
    subject: z.string().min(1).max(150),
    body: z.string().min(1).max(3000),
    gmailStatus: z.enum(["saving", "saved", "uncertain"]).optional(),
    gmailDraftId: line(500).min(1).optional(),
  }).optional(),
});

export type AgentBrief = z.infer<typeof agentBrief>;
export type AgentEvidence = z.infer<typeof agentEvidence>;
export type AgentRun = z.infer<typeof agentRun>;
export interface AgentCapability { crm: boolean; gmail: boolean }
export interface AgentProposal {
  source: number;
  id: string;
  name: string;
  email: string;
  website: string;
  notes: string;
  blocked: string;
}

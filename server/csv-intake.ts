import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { csvFields, csvMaxBytes, csvMaxRows, parseProspectCsv, type CsvIntakeRow } from "../shared/csv-intake.ts";
import type { State } from "../shared/types.ts";
import { emailLeadId, id, leadId, log, now, profileUrl } from "./domain.ts";
import type { Store } from "./store.ts";
import type { TeamAuth } from "./team.ts";

const rowNumber = z.number().int().positive();
const inputSchema = z.object({
  campaignId: z.string().min(1),
  filename: z.string().trim().min(1).max(150).regex(/^[^/\\\x00-\x1f\x7f]+$/),
  csv: z.string().max(csvMaxBytes),
  mapping: z.partialRecord(z.enum(csvFields), z.number().int().nonnegative()),
  selected: z.array(rowNumber).min(1).max(csvMaxRows).optional(),
  accountId: z.string().min(1).optional(),
}).strict().refine(input => !input.selected || input.accountId, "Review the campaign account before importing.");

const fieldsSchema = z.object({
  name: z.string().min(1, "Map a name for this record.").max(100, "Name exceeds 100 characters."),
  profileUrl: z.string().max(500, "Profile URL exceeds 500 characters.").transform((value, ctx) => {
    if (!value) return "";
    try { return profileUrl(value); }
    catch { ctx.addIssue({ code: "custom", message: "Use a full LinkedIn profile URL." }); return z.NEVER; }
  }),
  email: z.union([z.literal(""), z.email().max(254)], { error: "Enter a valid supplied business email." })
    .transform(value => value.toLowerCase()),
  title: z.string().max(150, "Title exceeds 150 characters."),
  company: z.string().max(150, "Company exceeds 150 characters."),
  notes: z.string().max(500, "Evidence and notes exceed 500 characters."),
}).refine(fields => fields.profileUrl || fields.email, "Provide a LinkedIn profile or business email.");

type Identity = { profileUrl: string; email?: string };
function sharesIdentity(a: Identity, b: Identity) {
  return !!((a.profileUrl && a.profileUrl === b.profileUrl) || (a.email && a.email === b.email));
}
function linkedRecords(records: { row: number; fields: Identity }[], row: number) {
  const group = new Set(records.filter(item => item.row === row));
  for (const member of group) {
    for (const item of records) {
      if (sharesIdentity(member.fields, item.fields)) group.add(item);
    }
  }
  return [...group].sort((a, b) => a.row - b.row);
}

export function csvIntake(store: Store, auth: TeamAuth) {
  return async (req: Request, res: Response) => {
    const actor = auth.require(req, "operate");
    if (!store.sheets || store.syncError || store.changingWorkspace) throw new Error("Connect a healthy Sheets workspace before importing prospects.");
    const input = inputSchema.parse(req.body);
    const { header, records } = parseProspectCsv(input.csv);
    const columns = Object.values(input.mapping);
    if (input.mapping.name === undefined || (input.mapping.email === undefined && input.mapping.profileUrl === undefined)
      || columns.some(column => column >= header.length) || new Set(columns).size !== columns.length) {
      throw new Error("Map distinct columns for name and at least one contact identity.");
    }
    const sourceName = `CSV · ${input.filename}`;
    const observedAt = now();
    const parsed = records.map(({ row, cells }) => {
      const fields = Object.fromEntries(csvFields.map(field => [field, cells[input.mapping[field] ?? -1] ?? ""])) as CsvIntakeRow["fields"];
      return { row, fields, result: fieldsSchema.safeParse(fields), wrongWidth: cells.length !== header.length };
    });
    const selected = new Set(input.selected);
    if (input.selected && (selected.size !== input.selected.length || input.selected.some(row => !records.some(record => record.row === row)))) {
      throw new Error("Select only records from this CSV.");
    }

    function review(state: State, commit: boolean) {
      const campaign = state.campaigns.find(item => item.id === input.campaignId);
      const account = state.accounts.find(item => item.id === campaign?.accountId);
      if (!campaign || !account || account.status === "demo" || (account.linkedin && account.linkedin.ownerId !== actor.id)) {
        throw new Error("Choose a campaign with a real account you can use.");
      }
      if (commit && account.id !== input.accountId) throw new Error("The campaign account changed. Preview this CSV again.");
      const existing = state.leads.filter(lead => lead.accountId === account.id || lead.optedOut).map(lead => ({
        ...lead, profileUrl: lead.profileUrl ? profileUrl(lead.profileUrl) : "", email: lead.email?.trim().toLowerCase(),
      }));
      const valid = parsed.flatMap(item => !item.wrongWidth && item.result.success ? [{ row: item.row, fields: item.result.data }] : []);
      const rows = parsed.map(({ row, fields, result, wrongWidth }): CsvIntakeRow => {
        if (wrongWidth) return { row, fields, status: "invalid", detail: `Expected ${header.length} columns.` };
        if (!result.success) return { row, fields, status: "invalid", detail: result.error.issues[0].message };
        fields = result.data;
        const group = linkedRecords(valid, row);
        const matches = existing.filter(lead => group.some(item => sharesIdentity(item.fields, lead)));
        if (matches.some(lead => lead.optedOut)) {
          return { row, fields, status: "excluded", detail: "This identity matches an opted-out prospect." };
        }
        const identities = [...group.map(item => item.fields), ...matches];
        const urls = new Set(identities.map(item => item.profileUrl).filter(Boolean));
        const emails = new Set(identities.map(item => item.email).filter(Boolean));
        if (matches.length > 1 || urls.size > 1 || emails.size > 1) {
          return { row, fields, status: "conflict", detail: "Contact identities disagree. Verify the profile and email before importing." };
        }
        const representative = group.find(item => item.fields.profileUrl && item.fields.email) ?? group[0];
        if (matches.length || representative.row !== row) {
          return { row, fields, status: "duplicate", detail: "This identity already exists in the account or another record in this file." };
        }
        return { row, fields, status: "ready", detail: "" };
      });
      if (!commit) return { rows, source: sourceName, campaign: campaign.name, accountId: account.id, accountName: account.name, observedAt };

      const reviewed = rows.filter(row => selected.has(row.row));
      const ready = reviewed.filter(row => row.status === "ready");
      if (ready.length) {
        let source = state.sources.find(item => item.spreadsheetId === "" && item.tab === sourceName);
        if (!source) {
          source = { id: id(), name: sourceName, spreadsheetId: "", tab: sourceName, mapping: {}, importedAt: observedAt, count: 0 };
          state.sources.push(source);
        }
        const batchId = createHash("sha256").update(input.csv).update("\0").update(JSON.stringify(csvFields.map(field => input.mapping[field]))).digest("hex");
        for (const { row, fields } of ready) {
          const key = fields.profileUrl ? leadId(account.id, fields.profileUrl) : emailLeadId(account.id, fields.email);
          state.leads.push({
            ...fields, id: key, accountId: account.id, sourceId: source.id,
            relationship: "unknown", optedOut: false, outreachApproval: "pending",
            csvIntake: { batchId, row, observedAt },
          });
        }
        const sourceId = source.id;
        source.count = state.leads.filter(lead => lead.sourceId === sourceId).length;
        source.importedAt = observedAt;
        log(state, "CSV prospects imported", `${ready.length} added for review · ${reviewed.length - ready.length} held`, "sheet");
      }
      const count = (status: CsvIntakeRow["status"]) => reviewed.filter(row => row.status === status).length;
      return { imported: ready.length, duplicate: count("duplicate"), excluded: count("excluded"), conflict: count("conflict"), invalid: count("invalid") };
    }
    if (!input.selected) {
      res.json(review(store.state, false));
      return;
    }
    const result = await store.change(state => {
      auth.require(req, "operate");
      return review(state, true);
    });
    res.json(result);
  };
}

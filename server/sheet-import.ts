import { z } from "zod";
import type { Relationship, State } from "../shared/types.ts";
import { emailLeadId, id, leadId, log, now, profileUrl } from "./domain.ts";

interface SheetImport {
  spreadsheetId: string;
  tab: string;
  name: string;
  accountId: string;
  mapping: Record<string, string>;
}

export function importSheetRows(state: State, input: SheetImport, rows: string[][]) {
  const headers = rows[0] ?? [];
  if (new Set(headers).size !== headers.length)
    throw new Error(
      "Source headers must be unique. Rename duplicate columns first.",
    );
  if (!headers.includes(input.mapping.name))
    throw new Error("Map the name column before importing.");
  if (!headers.includes(input.mapping.profileUrl) && !headers.includes(input.mapping.email)) throw new Error("Map a LinkedIn URL or email column before importing.");
  const value = (row: string[], field: string) =>
    String(row[headers.indexOf(input.mapping[field])] ?? "").trim();
  if (!state.accounts.some((account) => account.id === input.accountId))
    throw new Error("This item no longer exists. Refresh the workspace.");
  let source = state.sources.find(
    (s) => s.spreadsheetId === input.spreadsheetId && s.tab === input.tab,
  );
  if (!source) {
    source = {
      id: id(),
      name: input.name,
      spreadsheetId: input.spreadsheetId,
      tab: input.tab,
      mapping: input.mapping,
      importedAt: now(),
      count: 0,
    };
    state.sources.push(source);
  }
  let imported = 0;
  let skipped = 0;
  let invalid = 0;
  for (const row of rows.slice(1)) {
    if (!row.some(Boolean)) continue;
    let url = "";
    const suppliedEmail = z.email().safeParse(value(row, "email"));
    if (value(row, "profileUrl")) {
      try { url = profileUrl(value(row, "profileUrl")); }
      catch { invalid++; continue; }
    }
    if (!url && !suppliedEmail.success) { invalid++; continue; }
    if (!value(row, "name")) {
      invalid++;
      continue;
    }
    const email = suppliedEmail.success ? suppliedEmail.data.toLowerCase() : "";
    const key = url ? leadId(input.accountId, url) : emailLeadId(input.accountId, email);
    if (state.leads.some((l) => l.id === key || (email && l.accountId === input.accountId && l.email?.toLowerCase() === email))) {
      skipped++;
      continue;
    }
    const relationship = value(row, "relationship")
      .toLowerCase()
      .replaceAll(" ", "_");
    state.leads.push({
      id: key,
      sourceId: source.id,
      accountId: input.accountId,
      name: value(row, "name"),
      profileUrl: url,
      title: value(row, "title"),
      company: value(row, "company"),
      notes: value(row, "notes"),
      email,
      website: z.url().safeParse(value(row, "website")).success ? value(row, "website") : "",
      outreachApproval: "pending",
      relationship: (url && [
        "not_connected",
        "pending",
        "connected",
        "unknown",
      ].includes(relationship)
        ? relationship
        : "unknown") as Relationship,
      optedOut: ["true", "yes", "1"].includes(
        value(row, "optedOut").toLowerCase(),
      ),
    });
    imported++;
  }
  const sourceId = source.id;
  source.count = state.leads.filter((lead) => lead.sourceId === sourceId).length;
  source.importedAt = now();
  source.mapping = input.mapping;
  log(
    state,
    "Leads imported from Sheets",
    `${imported} imported · ${skipped} duplicates · ${invalid} invalid rows`,
    "sheet",
  );
  return { imported, skipped, invalid };
}

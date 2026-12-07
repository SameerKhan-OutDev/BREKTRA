import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { canIssueRecovery, type Member } from "../shared/outreach.ts";
import { normalizeEmail, type Gmail } from "./gmail.ts";
import type { Secrets } from "./private-store.ts";
import type { Store } from "./store.ts";
import type { TeamAuth } from "./team.ts";

const lifetime = 15 * 60_000;
const senderKey = "team.recovery-mailbox";
const digest = (code: string) => createHash("sha256").update(code).digest("hex");
const invalidCode = () => new Error("This reset code is invalid or expired. Request a new code.");

export function passwordRecoveryApi(store: Store, auth: TeamAuth, secrets: Secrets, gmail: Pick<Gmail, "sendRecoveryCode">, now = Date.now) {
  const router = Router();
  const codes = new Map<string, { member: Member; channel: "email" | "administrator"; expires: number; epoch: number; revision: number }>();
  const limits = new Map<string, { count: number; expires: number }>();
  const available = () => auth.required && !store.syncError && !store.changingWorkspace;
  const active = (member: Member) => member.status === "active" && !member.pendingApproval && !member.deletedAt;
  const eligibleMailbox = (id: string | undefined) => id && available() && store.sheets
    ? store.state.mailboxes.find(m => m.id === id && m.provider === "gmail" && m.status === "connected") : undefined;
  const sender = async () => available() && store.sheets ? eligibleMailbox(await secrets.get<string>(senderKey)) : undefined;
  const limit = (key: string, max: number, duration: number) => {
    const time = now();
    for (const [id, value] of limits) if (value.expires <= time) limits.delete(id);
    const previous = limits.get(key);
    if (previous ? previous.count >= max : limits.size >= 10_000) return false;
    limits.set(key, { count: (previous?.count ?? 0) + 1, expires: previous?.expires ?? time + duration });
    return true;
  };
  const throttle = (key: string, max: number, duration: number) => {
    if (!limit(key, max, duration)) throw Object.assign(new Error("Too many recovery attempts. Wait a few minutes and try again."), { status: 429 });
  };
  const issue = (member: Member, channel: "email" | "administrator") => {
    const code = randomBytes(24).toString("base64url"), expires = now() + lifetime;
    for (const [key, value] of codes) {
      if (value.expires <= now() || (channel === "administrator" && value.member.id === member.id && value.channel === channel)) codes.delete(key);
    }
    const key = digest(code);
    codes.set(key, { member: { ...member }, channel, expires, epoch: store.workspaceEpoch, revision: auth.passwordRevision(member.id) });
    return { code, key, expires };
  };
  const valid = (key: string) => {
    const record = codes.get(key);
    if (!record || record.expires <= now() || !available() || record.epoch !== store.workspaceEpoch ||
        record.revision !== auth.passwordRevision(record.member.id)) return undefined;
    return store.state.members.find(m => m.id === record.member.id && m.email === record.member.email && m.role === record.member.role && active(m));
  };
  const emailCode = async (email: string) => {
    const mailbox = await sender();
    const member = store.state.members.find(m => m.email.toLowerCase() === email && active(m));
    if (!mailbox || !member || !limit("outgoing-email", 30, lifetime)) return;
    const { code, key } = issue(member, "email");
    await gmail.sendRecoveryCode(mailbox, member.email, code, async () => {
      if ((await sender())?.id !== mailbox.id || !valid(key)) throw invalidCode();
    });
  };

  router.get("/auth/password-recovery", async (_req, res) => res.json({ emailAvailable: !!await sender() }));
  router.post("/auth/password-recovery/request", (req, res) => {
    const { email } = z.object({ email: z.string().trim().pipe(z.email().max(320)) }).strict().parse(req.body);
    const address = normalizeEmail(email);
    throttle(`request:${req.socket.remoteAddress}`, 12, lifetime);
    if (limit(`email:${address}`, 1, 120_000)) {
      // Provider response and account existence never affect the public response.
      void emailCode(address).catch(() => console.warn("BREKTRA could not confirm delivery of a password recovery email."));
    }
    res.status(202).json({ ok: true });
  });
  router.post("/auth/password-recovery/reset", async (req, res) => {
    throttle(`reset:${req.socket.remoteAddress}`, 30, lifetime);
    const { code, password } = z.object({ code: z.string().trim(), password: z.string().min(12).max(200) }).strict().parse(req.body);
    if (!/^[\w-]{32}$/.test(code)) throw invalidCode();
    const key = digest(code), member = valid(key);
    if (!member) throw invalidCode();
    await auth.resetPassword(member.id, password, () => !!valid(key));
    for (const [id, record] of codes) if (record.member.id === member.id) codes.delete(id);
    res.json({ ok: true });
  });
  router.post("/team/members/:memberId/recovery-code", async (req, res) => {
    const actor = auth.require(req, "manage");
    throttle(`admin:${actor.id}`, 8, lifetime);
    const { password } = z.object({ password: z.string().min(1).max(200) }).strict().parse(req.body);
    const epoch = store.workspaceEpoch;
    await auth.verifyCurrentPassword(actor.id, password);
    const current = auth.require(req, "manage");
    const member = store.state.members.find(m => m.id === req.params.memberId);
    if (!available() || epoch !== store.workspaceEpoch || !member || !canIssueRecovery(current, member)) {
      throw Object.assign(new Error("You cannot issue a recovery code for this account."), { status: 403 });
    }
    const { code, expires } = issue(member, "administrator");
    res.status(201).json({ code, expires });
  });
  router.put("/team/recovery-mailbox", async (req, res) => {
    if (auth.require(req, "manage").role !== "owner" || !available()) throw Object.assign(new Error("Only the workspace owner can configure recovery email."), { status: 403 });
    const { mailboxId } = z.object({ mailboxId: z.string().min(1).max(100).nullable() }).strict().parse(req.body);
    if (mailboxId && !eligibleMailbox(mailboxId)) throw new Error("Select a connected Gmail mailbox.");
    await secrets.set(senderKey, mailboxId ?? undefined);
    res.json({ mailboxId });
  });
  router.get("/team/recovery-mailbox", async (req, res) => {
    if (auth.require(req, "manage").role !== "owner" || !auth.required) throw Object.assign(new Error("Only the workspace owner can configure recovery email."), { status: 403 });
    res.json({ mailboxId: await secrets.get<string>(senderKey) ?? null });
  });
  return router;
}

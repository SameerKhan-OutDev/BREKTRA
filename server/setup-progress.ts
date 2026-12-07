import { Router } from "express";
import { z } from "zod";
import { linkedInStatuses, linkedInSteps, searchStatuses } from "../shared/setup-progress.ts";
import type { Secrets } from "./private-store.ts";
import type { TeamAuth } from "./team.ts";

const guideName = z.enum(["linkedin", "search"]);
const update = z.object({ progress: z.unknown(), importLegacy: z.boolean().optional() }).strict();
const setupProgress = {
  linkedin: z.object({ status: z.enum(linkedInStatuses), step: z.enum(linkedInSteps), admin: z.boolean().optional() }).strict(),
  search: z.enum(searchStatuses),
};

export function setupProgressApi(auth: TeamAuth, secrets: Secrets) {
  const router = Router();
  let writes = Promise.resolve();
  router.get("/setup-progress/:guide", async (req, res) => {
    const guide = guideName.parse(req.params.guide);
    const user = auth.require(req, guide === "search" ? "manage" : undefined);
    res.json({ progress: await secrets.get(`setup.progress.${user.id}.${guide}`) ?? null });
  });
  router.put("/setup-progress/:guide", async (req, res) => {
    const guide = guideName.parse(req.params.guide);
    const user = auth.require(req, guide === "search" ? "manage" : undefined);
    const { progress, importLegacy } = update.parse(req.body);
    const value = setupProgress[guide].parse(progress);
    const key = `setup.progress.${user.id}.${guide}`;
    const save = writes.then(async () => {
      const existing = await secrets.get(key);
      if (importLegacy && existing !== undefined) return existing;
      await secrets.set(key, value);
      return value;
    });
    writes = save.then(() => {}, () => {});
    res.json({ progress: await save });
  });
  return router;
}

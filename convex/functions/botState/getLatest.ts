import { query } from "../../_generated/server";

export const getLatest = query(async (ctx) => {
  const latest = await ctx.db.query("botState").order("desc").first();
  return latest ?? null;
});

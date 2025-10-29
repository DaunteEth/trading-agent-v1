/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agents_getAgentRuns from "../agents/getAgentRuns.js";
import type * as agents_logAgentRun from "../agents/logAgentRun.js";
import type * as botState_getLatest from "../botState/getLatest.js";
import type * as botState_upsert from "../botState/upsert.js";
import type * as cadence_getCadenceDashboard from "../cadence/getCadenceDashboard.js";
import type * as cadence_getRecentSummaries from "../cadence/getRecentSummaries.js";
import type * as cadence_logSummary from "../cadence/logSummary.js";
import type * as cron_logCadenceSnapshot from "../cron/logCadenceSnapshot.js";
import type * as cron_runDailyAnalysis from "../cron/runDailyAnalysis.js";
import type * as metrics_computeMetrics from "../metrics/computeMetrics.js";
import type * as trades_getRecentTrades from "../trades/getRecentTrades.js";
import type * as trades_logTrade from "../trades/logTrade.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  "agents/getAgentRuns": typeof agents_getAgentRuns;
  "agents/logAgentRun": typeof agents_logAgentRun;
  "botState/getLatest": typeof botState_getLatest;
  "botState/upsert": typeof botState_upsert;
  "cadence/getCadenceDashboard": typeof cadence_getCadenceDashboard;
  "cadence/getRecentSummaries": typeof cadence_getRecentSummaries;
  "cadence/logSummary": typeof cadence_logSummary;
  "cron/logCadenceSnapshot": typeof cron_logCadenceSnapshot;
  "cron/runDailyAnalysis": typeof cron_runDailyAnalysis;
  "metrics/computeMetrics": typeof metrics_computeMetrics;
  "trades/getRecentTrades": typeof trades_getRecentTrades;
  "trades/logTrade": typeof trades_logTrade;
}>;
declare const fullApiWithMounts: typeof fullApi;

export declare const api: FilterApi<
  typeof fullApiWithMounts,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApiWithMounts,
  FunctionReference<any, "internal">
>;

export declare const components: {};

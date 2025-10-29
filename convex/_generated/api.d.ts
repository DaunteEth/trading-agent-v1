/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as convex__generated_api from "../convex/_generated/api.js";
import type * as convex__generated_server from "../convex/_generated/server.js";
import type * as crons from "../crons.js";
import type * as functions__generated_api from "../functions/_generated/api.js";
import type * as functions__generated_server from "../functions/_generated/server.js";
import type * as functions_agents_getAgentRuns from "../functions/agents/getAgentRuns.js";
import type * as functions_agents_logAgentRun from "../functions/agents/logAgentRun.js";
import type * as functions_botState_getLatest from "../functions/botState/getLatest.js";
import type * as functions_botState_upsert from "../functions/botState/upsert.js";
import type * as functions_cadence_getCadenceDashboard from "../functions/cadence/getCadenceDashboard.js";
import type * as functions_cadence_getRecentSummaries from "../functions/cadence/getRecentSummaries.js";
import type * as functions_cadence_logSummary from "../functions/cadence/logSummary.js";
import type * as functions_cron_logCadenceSnapshot from "../functions/cron/logCadenceSnapshot.js";
import type * as functions_cron_logMediumDryRun from "../functions/cron/logMediumDryRun.js";
import type * as functions_cron_runDailyAnalysis from "../functions/cron/runDailyAnalysis.js";
import type * as functions_maintenance_resetPaperState from "../functions/maintenance/resetPaperState.js";
import type * as functions_metrics_computeMetrics from "../functions/metrics/computeMetrics.js";
import type * as functions_tickers_listTickers from "../functions/tickers/listTickers.js";
import type * as functions_tickers_updateTickerState from "../functions/tickers/updateTickerState.js";
import type * as functions_tickers_upsertTicker from "../functions/tickers/upsertTicker.js";
import type * as functions_trades_getRecentTrades from "../functions/trades/getRecentTrades.js";
import type * as functions_trades_logTrade from "../functions/trades/logTrade.js";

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
  "convex/_generated/api": typeof convex__generated_api;
  "convex/_generated/server": typeof convex__generated_server;
  crons: typeof crons;
  "functions/_generated/api": typeof functions__generated_api;
  "functions/_generated/server": typeof functions__generated_server;
  "functions/agents/getAgentRuns": typeof functions_agents_getAgentRuns;
  "functions/agents/logAgentRun": typeof functions_agents_logAgentRun;
  "functions/botState/getLatest": typeof functions_botState_getLatest;
  "functions/botState/upsert": typeof functions_botState_upsert;
  "functions/cadence/getCadenceDashboard": typeof functions_cadence_getCadenceDashboard;
  "functions/cadence/getRecentSummaries": typeof functions_cadence_getRecentSummaries;
  "functions/cadence/logSummary": typeof functions_cadence_logSummary;
  "functions/cron/logCadenceSnapshot": typeof functions_cron_logCadenceSnapshot;
  "functions/cron/logMediumDryRun": typeof functions_cron_logMediumDryRun;
  "functions/cron/runDailyAnalysis": typeof functions_cron_runDailyAnalysis;
  "functions/maintenance/resetPaperState": typeof functions_maintenance_resetPaperState;
  "functions/metrics/computeMetrics": typeof functions_metrics_computeMetrics;
  "functions/tickers/listTickers": typeof functions_tickers_listTickers;
  "functions/tickers/updateTickerState": typeof functions_tickers_updateTickerState;
  "functions/tickers/upsertTicker": typeof functions_tickers_upsertTicker;
  "functions/trades/getRecentTrades": typeof functions_trades_getRecentTrades;
  "functions/trades/logTrade": typeof functions_trades_logTrade;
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

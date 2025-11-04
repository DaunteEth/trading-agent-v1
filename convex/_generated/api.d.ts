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
import type * as analytics_analyzeRecentRuns from "../analytics/analyzeRecentRuns.js";
import type * as analytics_getStopTargetMetrics from "../analytics/getStopTargetMetrics.js";
import type * as analytics_getTradeMetrics from "../analytics/getTradeMetrics.js";
import type * as backtesting_getBacktest from "../backtesting/getBacktest.js";
import type * as backtesting_listBacktests from "../backtesting/listBacktests.js";
import type * as backtesting_runAIBacktest from "../backtesting/runAIBacktest.js";
import type * as backtesting_storeBacktestResults from "../backtesting/storeBacktestResults.js";
import type * as botConfig_updateFeatures from "../botConfig/updateFeatures.js";
import type * as botConfig_upsert from "../botConfig/upsert.js";
import type * as botControl_actions from "../botControl/actions.js";
import type * as botControl_checkProcess from "../botControl/checkProcess.js";
import type * as botControl_getCurrentSession from "../botControl/getCurrentSession.js";
import type * as botControl_reset from "../botControl/reset.js";
import type * as botControl_state from "../botControl/state.js";
import type * as botControl_stopAllInstances from "../botControl/stopAllInstances.js";
import type * as botState_getLatest from "../botState/getLatest.js";
import type * as botState_getStateHistory from "../botState/getStateHistory.js";
import type * as botState_upsert from "../botState/upsert.js";
import type * as cadence_getCadenceDashboard from "../cadence/getCadenceDashboard.js";
import type * as cadence_getRecentSummaries from "../cadence/getRecentSummaries.js";
import type * as cadence_logSummary from "../cadence/logSummary.js";
import type * as chat_getHistory from "../chat/getHistory.js";
import type * as chat_getSessions from "../chat/getSessions.js";
import type * as chat_sendMessage from "../chat/sendMessage.js";
import type * as chat_storeMessage from "../chat/storeMessage.js";
import type * as convex__generated_api from "../convex/_generated/api.js";
import type * as convex__generated_server from "../convex/_generated/server.js";
import type * as cron_logCadenceSnapshot from "../cron/logCadenceSnapshot.js";
import type * as cron_logMediumDryRun from "../cron/logMediumDryRun.js";
import type * as cron_runDailyAnalysis from "../cron/runDailyAnalysis.js";
import type * as cron_runStrategyAnalysis from "../cron/runStrategyAnalysis.js";
import type * as crons from "../crons.js";
import type * as dashboard_getAccountValueHistory from "../dashboard/getAccountValueHistory.js";
import type * as dashboard_getBotConfig from "../dashboard/getBotConfig.js";
import type * as dashboard_getPerformanceMetrics from "../dashboard/getPerformanceMetrics.js";
import type * as dashboard_getTradeList from "../dashboard/getTradeList.js";
import type * as dataCollection_cleanupOldCandles from "../dataCollection/cleanupOldCandles.js";
import type * as dataCollection_getHistoricalCandles from "../dataCollection/getHistoricalCandles.js";
import type * as dataCollection_storeCandles from "../dataCollection/storeCandles.js";
import type * as indicators_getLatestIndicators from "../indicators/getLatestIndicators.js";
import type * as maintenance_resetPaperState from "../maintenance/resetPaperState.js";
import type * as market_analyzeMarketContext from "../market/analyzeMarketContext.js";
import type * as market_getHistoricalPerformance from "../market/getHistoricalPerformance.js";
import type * as market_getLivePrices from "../market/getLivePrices.js";
import type * as metrics_computeMetrics from "../metrics/computeMetrics.js";
import type * as rules_createRule from "../rules/createRule.js";
import type * as rules_getRules from "../rules/getRules.js";
import type * as strategyParams_getLatestParams from "../strategyParams/getLatestParams.js";
import type * as strategyParams_upsertParams from "../strategyParams/upsertParams.js";
import type * as tickers_listTickers from "../tickers/listTickers.js";
import type * as tickers_updateTickerState from "../tickers/updateTickerState.js";
import type * as tickers_upsertTicker from "../tickers/upsertTicker.js";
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
  "analytics/analyzeRecentRuns": typeof analytics_analyzeRecentRuns;
  "analytics/getStopTargetMetrics": typeof analytics_getStopTargetMetrics;
  "analytics/getTradeMetrics": typeof analytics_getTradeMetrics;
  "backtesting/getBacktest": typeof backtesting_getBacktest;
  "backtesting/listBacktests": typeof backtesting_listBacktests;
  "backtesting/runAIBacktest": typeof backtesting_runAIBacktest;
  "backtesting/storeBacktestResults": typeof backtesting_storeBacktestResults;
  "botConfig/updateFeatures": typeof botConfig_updateFeatures;
  "botConfig/upsert": typeof botConfig_upsert;
  "botControl/actions": typeof botControl_actions;
  "botControl/checkProcess": typeof botControl_checkProcess;
  "botControl/getCurrentSession": typeof botControl_getCurrentSession;
  "botControl/reset": typeof botControl_reset;
  "botControl/state": typeof botControl_state;
  "botControl/stopAllInstances": typeof botControl_stopAllInstances;
  "botState/getLatest": typeof botState_getLatest;
  "botState/getStateHistory": typeof botState_getStateHistory;
  "botState/upsert": typeof botState_upsert;
  "cadence/getCadenceDashboard": typeof cadence_getCadenceDashboard;
  "cadence/getRecentSummaries": typeof cadence_getRecentSummaries;
  "cadence/logSummary": typeof cadence_logSummary;
  "chat/getHistory": typeof chat_getHistory;
  "chat/getSessions": typeof chat_getSessions;
  "chat/sendMessage": typeof chat_sendMessage;
  "chat/storeMessage": typeof chat_storeMessage;
  "convex/_generated/api": typeof convex__generated_api;
  "convex/_generated/server": typeof convex__generated_server;
  "cron/logCadenceSnapshot": typeof cron_logCadenceSnapshot;
  "cron/logMediumDryRun": typeof cron_logMediumDryRun;
  "cron/runDailyAnalysis": typeof cron_runDailyAnalysis;
  "cron/runStrategyAnalysis": typeof cron_runStrategyAnalysis;
  crons: typeof crons;
  "dashboard/getAccountValueHistory": typeof dashboard_getAccountValueHistory;
  "dashboard/getBotConfig": typeof dashboard_getBotConfig;
  "dashboard/getPerformanceMetrics": typeof dashboard_getPerformanceMetrics;
  "dashboard/getTradeList": typeof dashboard_getTradeList;
  "dataCollection/cleanupOldCandles": typeof dataCollection_cleanupOldCandles;
  "dataCollection/getHistoricalCandles": typeof dataCollection_getHistoricalCandles;
  "dataCollection/storeCandles": typeof dataCollection_storeCandles;
  "indicators/getLatestIndicators": typeof indicators_getLatestIndicators;
  "maintenance/resetPaperState": typeof maintenance_resetPaperState;
  "market/analyzeMarketContext": typeof market_analyzeMarketContext;
  "market/getHistoricalPerformance": typeof market_getHistoricalPerformance;
  "market/getLivePrices": typeof market_getLivePrices;
  "metrics/computeMetrics": typeof metrics_computeMetrics;
  "rules/createRule": typeof rules_createRule;
  "rules/getRules": typeof rules_getRules;
  "strategyParams/getLatestParams": typeof strategyParams_getLatestParams;
  "strategyParams/upsertParams": typeof strategyParams_upsertParams;
  "tickers/listTickers": typeof tickers_listTickers;
  "tickers/updateTickerState": typeof tickers_updateTickerState;
  "tickers/upsertTicker": typeof tickers_upsertTicker;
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

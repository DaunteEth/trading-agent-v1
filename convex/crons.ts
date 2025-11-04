import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
	"dailyAnalysis",
	{
		hourUTC: 0,
		minuteUTC: 0,
	},
	internal.cron.runDailyAnalysis.runDailyAnalysis,
);

// Reduce cadence snapshot to every 15 min (was 5 min)
crons.interval(
	"cadenceSnapshot",
	{
		seconds: 900, // 15 minutes
	},
	internal.cron.logCadenceSnapshot.logCadenceSnapshot,
);

// DISABLED: Dry runs not needed with live bot running
// crons.interval(
// 	"mediumCadenceDryRun",
// 	{
// 		seconds: 900,
// 	},
// 	internal.cron.logMediumDryRun.logMediumCadenceDryRun,
// );

// Add strategy analysis every 6 hours
crons.interval(
	"strategyAnalysis",
	{
		seconds: 21600, // 6 hours
	},
	internal.cron.runStrategyAnalysis.runStrategyAnalysis,
);

// DISABLED: Indicators are computed in-memory by bot-core/market-data/state.ts
// marketIndicators table not used - indicators cached in bot runtime with 30s TTL
// crons.interval(
// 	"computeIndicators",
// 	{
// 		seconds: 60,
// 	},
// 	internal.cron.computeIndicators.computeIndicators,
// );

export default crons;

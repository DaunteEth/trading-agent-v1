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

crons.interval(
	"mediumCadenceDryRun",
	{
		seconds: 900,
	},
	internal.cron.logMediumDryRun.logMediumCadenceDryRun,
);

// Add strategy analysis every 6 hours
crons.interval(
	"strategyAnalysis",
	{
		seconds: 21600, // 6 hours
	},
	internal.cron.runStrategyAnalysis.runStrategyAnalysis,
);

export default crons;

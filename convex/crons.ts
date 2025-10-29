import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
	"dailyAnalysis",
	{
		hourUTC: 0,
		minuteUTC: 0,
	},
	internal.functions.cron.runDailyAnalysis.runDailyAnalysis,
);

crons.interval(
	"cadenceSnapshot",
	{
		seconds: 300,
	},
	internal.functions.cron.logCadenceSnapshot.snapshotCadenceDiagnostics,
);

crons.interval(
	"mediumCadenceDryRun",
	{
		seconds: 900,
	},
	internal.functions.cron.logMediumDryRun.logMediumCadenceDryRun,
);

export default crons;

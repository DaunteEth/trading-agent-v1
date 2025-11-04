import { query } from "../_generated/server";
import { v } from "convex/values";

/**
 * Analyze recent agent runs to identify why trades aren't executing
 */
export const analyzeRecentRuns = query({
	args: {
		limit: v.optional(v.number()),
	},
	returns: v.object({
		totalRuns: v.number(),
		byCoin: v.record(
			v.string(),
			v.object({
				runs: v.number(),
				holds: v.number(),
				trades: v.number(),
				avgRiskReward: v.union(v.number(), v.null()),
				riskRewardGateBlocks: v.number(),
				momentumGateBlocks: v.number(),
				volatilityGateBlocks: v.number(),
				openRiskGateBlocks: v.number(),
				historyGateBlocks: v.number(),
				recentRationales: v.array(v.string()),
			}),
		),
	}),
	handler: async (ctx, args) => {
		// Get current session - only analyze runs from active session
		const botState = await ctx.db.query("botControl").first();
		const sessionId = botState?.isRunning ? botState.sessionId : null;
		
		if (!sessionId) {
			// No active session - return empty
			return {
				totalRuns: 0,
				byCoin: {},
			};
		}
		
		const limit = args.limit ?? 100;
		const runs = await ctx.db
			.query("agentRuns")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.order("desc")
			.take(limit);

		const byCoin: Record<
			string,
			{
				runs: number;
				holds: number;
				trades: number;
				riskRewardRatios: number[];
				riskRewardGateBlocks: number;
				momentumGateBlocks: number;
				volatilityGateBlocks: number;
				openRiskGateBlocks: number;
				historyGateBlocks: number;
				recentRationales: string[];
			}
		> = {};

		for (const run of runs) {
			const coin = run.coin ?? "UNKNOWN";
			if (!byCoin[coin]) {
				byCoin[coin] = {
					runs: 0,
					holds: 0,
					trades: 0,
					riskRewardRatios: [],
					riskRewardGateBlocks: 0,
					momentumGateBlocks: 0,
					volatilityGateBlocks: 0,
					openRiskGateBlocks: 0,
					historyGateBlocks: 0,
					recentRationales: [],
				};
			}

			byCoin[coin].runs++;
			
			// Check if trade was executed
			const hasTrade = run.toolCalls?.some(
				(call: any) => call.name === "execute_trade" && call.output?.success === true,
			);
			
			if (hasTrade) {
				byCoin[coin].trades++;
			} else {
				byCoin[coin].holds++;
			}

			// Parse snapshot to check gates (filters are in snapshot JSON)
			try {
				if (run.snapshot) {
					const snapshot = typeof run.snapshot === "string" ? JSON.parse(run.snapshot) : run.snapshot;
					
					if (snapshot.riskRewardGate === true) {
						byCoin[coin].riskRewardGateBlocks++;
					}
					if (snapshot.momentumGate === true) {
						byCoin[coin].momentumGateBlocks++;
					}
					if (snapshot.volatilityGate === true) {
						byCoin[coin].volatilityGateBlocks++;
					}
					if (snapshot.openRiskGate === true) {
						byCoin[coin].openRiskGateBlocks++;
					}
					if (snapshot.historyGate === true) {
						byCoin[coin].historyGateBlocks++;
					}
					
					if (snapshot.riskRewardRatio !== null && snapshot.riskRewardRatio !== undefined) {
						byCoin[coin].riskRewardRatios.push(snapshot.riskRewardRatio);
					}
				}
			} catch (e) {
				// Ignore parse errors
			}

			// Store recent rationales
			if (run.rationale && byCoin[coin].recentRationales.length < 5) {
				byCoin[coin].recentRationales.push(run.rationale);
			}
		}

		// Convert to return format
		const result: Record<
			string,
			{
				runs: number;
				holds: number;
				trades: number;
				avgRiskReward: number | null;
				riskRewardGateBlocks: number;
				momentumGateBlocks: number;
				volatilityGateBlocks: number;
				openRiskGateBlocks: number;
				historyGateBlocks: number;
				recentRationales: string[];
			}
		> = {};

		for (const [coin, data] of Object.entries(byCoin)) {
			result[coin] = {
				runs: data.runs,
				holds: data.holds,
				trades: data.trades,
				avgRiskReward:
					data.riskRewardRatios.length > 0
						? data.riskRewardRatios.reduce((a, b) => a + b, 0) / data.riskRewardRatios.length
						: null,
				riskRewardGateBlocks: data.riskRewardGateBlocks,
				momentumGateBlocks: data.momentumGateBlocks,
				volatilityGateBlocks: data.volatilityGateBlocks,
				openRiskGateBlocks: data.openRiskGateBlocks,
				historyGateBlocks: data.historyGateBlocks,
				recentRationales: data.recentRationales,
			};
		}

		return {
			totalRuns: runs.length,
			byCoin: result,
		};
	},
});


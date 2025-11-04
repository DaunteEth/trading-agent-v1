"use node";

import { action } from "../_generated/server";
import { api } from "../_generated/api";
import { v } from "convex/values";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

/**
 * Stop all bot instances - kills all tsx/node processes running bot-core/main.ts
 * Also releases lock file and sets bot control state to stopped
 */
export const stopAllInstances = action({
	args: {},
	returns: v.object({
		success: v.boolean(),
		killedProcesses: v.number(),
		message: v.string(),
	}),
	handler: async (ctx) => {
		let killedCount = 0;
		const killedPids = new Set<string>();
		
		try {
			// Kill all tsx processes running bot-core/main.ts
			try {
				const { stdout } = await execAsync("ps aux | grep 'tsx bot-core/main.ts' | grep -v grep | awk '{print $2}'");
				const pids = stdout.trim().split('\n').filter(Boolean);
				
				for (const pid of pids) {
					try {
						process.kill(Number.parseInt(pid, 10), 'SIGTERM');
						killedPids.add(pid);
						killedCount++;
					} catch (err) {
						// Process might already be dead
						console.warn(`Failed to kill PID ${pid}:`, err);
					}
				}
			} catch (err) {
				// No processes found - that's okay
				console.log("No tsx bot processes found");
			}
			
			// Also try killing any node processes that might be running the bot
			try {
				const { stdout } = await execAsync("ps aux | grep 'bot-core/main' | grep -v grep | awk '{print $2}'");
				const nodePids = stdout.trim().split('\n').filter(Boolean);
				
				for (const pid of nodePids) {
					if (!killedPids.has(pid)) {
						try {
							process.kill(Number.parseInt(pid, 10), 'SIGTERM');
							killedPids.add(pid);
							killedCount++;
						} catch (err) {
							// Process might already be dead
						}
					}
				}
			} catch (err) {
				// No processes found
			}
			
			// Remove lock file
			try {
				await execAsync("rm -f /tmp/hyperliquid-bot.lock");
			} catch (err) {
				console.warn("Failed to remove lock file:", err);
			}
			
			// ALWAYS sync bot control state to stopped (preserve sessionId)
			// This fixes mismatches where Convex says running but process isn't
			const existing = await ctx.runQuery(api.botControl.state.getBotControlState, {});
			if (existing) {
				await ctx.runMutation(api.botControl.state.upsertState, {
					isRunning: false,
					startedAt: existing.startedAt,
					stoppedAt: Date.now(),
					sessionId: existing.sessionId, // Preserve session
				});
				console.log(`[BotControl] State synced to STOPPED - Session: ${existing.sessionId}`);
			} else {
				// No state exists - create stopped state with new sessionId
				const now = Date.now();
				const sessionId = `session_${now}_${Math.random().toString(36).substr(2, 9)}`;
				await ctx.runMutation(api.botControl.state.upsertState, {
					isRunning: false,
					startedAt: now,
					stoppedAt: now,
					sessionId,
				});
				console.log(`[BotControl] Created STOPPED state - Session: ${sessionId}`);
			}
			
			return {
				success: true,
				killedProcesses: killedCount,
				message: `Stopped ${killedCount} bot process${killedCount !== 1 ? 'es' : ''}`,
			};
		} catch (error) {
			console.error("Failed to stop all instances:", error);
			return {
				success: false,
				killedProcesses: killedCount,
				message: `Error: ${error instanceof Error ? error.message : String(error)}`,
			};
		}
	},
});


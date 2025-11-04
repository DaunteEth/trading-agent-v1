"use node";

import { action } from "../_generated/server";
import { api } from "../_generated/api";
import { v } from "convex/values";

/**
 * Check if bot process is actually running
 * Uses PID and heartbeat stored in Convex botControl table
 */
export const checkProcess = action({
	args: {},
	returns: v.object({
		isRunning: v.boolean(),
		pid: v.optional(v.number()),
		message: v.string(),
		lastHeartbeat: v.optional(v.number()),
		heartbeatAge: v.optional(v.number()),
	}),
	handler: async (ctx): Promise<{
		isRunning: boolean;
		pid?: number;
		message: string;
		lastHeartbeat?: number;
		heartbeatAge?: number;
	}> => {
		try {
			const botState = await ctx.runQuery(api.botControl.state.getBotControlState, {});
			
			if (!botState) {
				return {
					isRunning: false,
					pid: undefined,
					message: "No bot control state found",
					lastHeartbeat: undefined,
					heartbeatAge: undefined,
				};
			}
			
			const pid: number | undefined = botState.pid;
			const lastHeartbeat: number | undefined = botState.lastHeartbeat;
			const now = Date.now();
			const heartbeatAge: number | undefined = lastHeartbeat ? now - lastHeartbeat : undefined;
			
			// Consider process alive if heartbeat is less than 30 seconds old
			const isAlive = heartbeatAge !== undefined && heartbeatAge < 30000;
			
			if (!pid) {
				return {
					isRunning: false,
					pid: undefined,
					message: "Bot control state exists but no PID recorded",
					lastHeartbeat,
					heartbeatAge,
				};
			}
			
			if (!isAlive) {
				return {
					isRunning: false,
					pid,
					message: `Bot process PID ${pid} recorded but heartbeat stale (${heartbeatAge ? Math.floor(heartbeatAge / 1000) : 'unknown'}s old)`,
					lastHeartbeat,
					heartbeatAge,
				};
			}
			
			return {
				isRunning: true,
					pid,
				message: `Bot process alive (PID: ${pid}, heartbeat ${Math.floor(heartbeatAge! / 1000)}s ago)`,
				lastHeartbeat,
				heartbeatAge,
				};
		} catch (error) {
			return {
				isRunning: false,
				pid: undefined,
				message: `Error checking process: ${error instanceof Error ? error.message : String(error)}`,
				lastHeartbeat: undefined,
				heartbeatAge: undefined,
			};
		}
	},
});

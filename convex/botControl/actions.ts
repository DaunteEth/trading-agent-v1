"use node";

import { action } from "../_generated/server";
import { api } from "../_generated/api";
import { v } from "convex/values";

/**
 * Start bot session - marks bot as running
 * Preserves existing sessionId if resuming, creates new if fresh start
 */
export const startBot = action({
	args: {},
	returns: v.object({
		success: v.boolean(),
		sessionId: v.string(),
	}),
	handler: async (ctx) => {
		// Get existing state - ALWAYS preserve sessionId to maintain consistency
		const existingState = await ctx.runQuery(api.botControl.state.getBotControlState, {});
		
		// ALWAYS use existing sessionId if it exists - never create new one
		// This ensures bot process and UI use the same sessionId
		const sessionId: string = existingState?.sessionId ?? `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
		const startedAt: number = existingState?.startedAt ?? Date.now();
		
		// Store in database - mark as running
		await ctx.runMutation(api.botControl.state.upsertState, {
			isRunning: true,
			startedAt, // Preserve original start time if resuming
			stoppedAt: undefined,
			sessionId, // Use existing sessionId (critical for consistency)
		});
		
		const isResuming = existingState?.sessionId !== undefined;
		console.log(`[BotControl] Bot started - Session: ${sessionId}${isResuming ? ' (resumed)' : ' (new)'}`);
		return { success: true, sessionId };
	},
});

/**
 * Stop bot session - marks bot as stopped
 */
export const stopBot = action({
	args: {},
	returns: v.object({
		success: v.boolean(),
	}),
	handler: async (ctx) => {
		const current = await ctx.runQuery(api.botControl.state.getBotControlState, {});
		if (current?.isRunning) {
			await ctx.runMutation(api.botControl.state.upsertState, {
				isRunning: false,
				startedAt: current.startedAt,
				stoppedAt: Date.now(),
				sessionId: current.sessionId,
			});
			console.log(`[BotControl] Bot stopped - Session: ${current.sessionId}`);
		}
		return { success: true };
	},
});


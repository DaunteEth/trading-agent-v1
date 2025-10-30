import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export interface Position {
	coin: string;
	size: number;
	avgEntryPrice: number;
	stopPrice?: number;
	targetPrice?: number;
}

export interface BotState {
	equity: number;
	balance: number;
	openRisk: number;
	positions: Record<string, Position>;
	markPrices?: Record<string, number>;
}

export function usePositions() {
	const data = useQuery(api.botState.getLatest.getLatest, {});
	return { data: data ?? null, loading: data === undefined, error: null };
}


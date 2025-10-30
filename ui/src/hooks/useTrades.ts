import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export interface Trade {
	_id: string;
	ts: number;
	coin: string;
	side: 'buy' | 'sell';
	size: number;
	fillPrice: number;
	realizedPnl: number;
	rationale: string;
	cadence?: string;
	balanceAfter?: number;
	equityAfter?: number;
	openRiskAfter?: number;
}

export interface TradeListResult {
	trades: Trade[];
	isDone: boolean;
	continueCursor?: string;
}

export function useTrades(options?: {
	limit?: number;
	cursor?: string;
	coin?: string;
	sinceTs?: number;
}) {
	const data = useQuery(
		api.dashboard.getTradeList.getTradeList,
		{
			limit: options?.limit ?? 50,
			cursor: options?.cursor,
			coin: options?.coin,
			sinceTs: options?.sinceTs,
		}
	);
	
	return { data: data ?? null, loading: data === undefined, error: null };
}


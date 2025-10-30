import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export interface PerformanceMetrics {
	totalTrades: number;
	wins: number;
	losses: number;
	winRate: number;
	totalRealizedPnl: number;
	currentEquity: number;
	currentBalance: number;
	currentOpenRisk: number;
}

export function useMetrics(sinceTs?: number) {
	const data = useQuery(
		api.dashboard.getPerformanceMetrics.getPerformanceMetrics,
		sinceTs ? { sinceTs } : {}
	);
	
	return { 
		data: data ?? null, 
		loading: data === undefined, 
		error: null 
	};
}


import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export interface StopTargetMetrics {
	totalExits: number;
	stopHits: number;
	targetHits: number;
	partialExits: number;
	stopHitRate: number;
	targetHitRate: number;
	avgRealizedRR: number;
	byCoin: Record<
		string,
		{
			exits: number;
			stopHits: number;
			targetHits: number;
			partialExits: number;
			stopHitRate: number;
			targetHitRate: number;
		}
	>;
}

export function useStopTargetMetrics(sinceTs?: number, coin?: string) {
	const data = useQuery(
		api.analytics.getStopTargetMetrics.getStopTargetMetrics,
		{ sinceTs, coin }
	);
	
	return { 
		data: data ?? null, 
		loading: data === undefined, 
		error: null 
	};
}

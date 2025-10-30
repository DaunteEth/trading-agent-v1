import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';

export interface CadenceDashboard {
	coin: string;
	since: number;
	high: {
		decisions: number;
		holds: number;
		backpressure: {
			level: 'low' | 'medium' | 'high';
			warnings: number;
			avgQueueLength: number;
			avgDrops: number;
		};
	};
	medium: {
		decisions: number;
		holds: number;
		backpressure: {
			level: 'low' | 'medium' | 'high';
			warnings: number;
			avgQueueLength: number;
			avgDrops: number;
		};
	};
}

export function useCadenceDashboard(coin: string, lookbackMs?: number) {
	const data = useQuery(
		api.cadence.getCadenceDashboard.getCadenceDashboard,
		coin ? { coin, lookbackMs } : "skip"
	);
	
	return { data: data ?? null, loading: data === undefined, error: null };
}


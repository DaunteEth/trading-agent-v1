import React from 'react';
import { Skeleton } from '@/components/ui/Skeleton';

export function LoadingSpinner() {
	return (
		<div className="flex items-center justify-center p-8">
			<div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
		</div>
	);
}

export function LoadingCard() {
	return (
		<div className="rounded-lg border border-card-border bg-card p-6">
			<Skeleton className="h-6 w-32 mb-4" />
			<Skeleton className="h-4 w-full mb-2" />
			<Skeleton className="h-4 w-3/4" />
		</div>
	);
}


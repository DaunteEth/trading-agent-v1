import React from 'react';

interface StatusIndicatorProps {
	connected: boolean;
	className?: string;
}

export function StatusIndicator({ connected, className }: StatusIndicatorProps) {
	return (
		<div className={`flex items-center gap-2 ${className || ''}`}>
			<div className={`h-2 w-2 rounded-full ${connected ? 'bg-success' : 'bg-error'}`} />
			<span className="text-sm text-muted-foreground">
				{connected ? 'Connected' : 'Disconnected'}
			</span>
		</div>
	);
}


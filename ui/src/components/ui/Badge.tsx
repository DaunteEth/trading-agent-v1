import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
	variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'outline';
}

export const Badge = React.forwardRef<HTMLDivElement, BadgeProps>(
	({ className, variant = 'default', ...props }, ref) => {
		const baseStyles = 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2';
		
		const variants = {
			default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
			success: 'border-transparent bg-success text-success-foreground',
			warning: 'border-transparent bg-warning text-warning-foreground',
			error: 'border-transparent bg-error text-error-foreground',
			info: 'border-transparent bg-info text-info-foreground',
			outline: 'text-foreground',
		};

		return (
			<div
				ref={ref}
				className={cn(baseStyles, variants[variant], className)}
				{...props}
			/>
		);
	}
);

Badge.displayName = 'Badge';


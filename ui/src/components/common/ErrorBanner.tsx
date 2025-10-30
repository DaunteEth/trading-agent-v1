import React from 'react';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';

interface ErrorBannerProps {
	title: string;
	message: string;
	onDismiss?: () => void;
	className?: string;
}

export function ErrorBanner({ title, message, onDismiss, className }: ErrorBannerProps) {
	return (
		<motion.div
			initial={{ opacity: 0, y: -10 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: -10 }}
			className={cn(
				'rounded-lg border border-error/50 bg-error/10 p-4 text-error',
				className
			)}
		>
			<div className="flex items-start justify-between">
				<div className="flex-1">
					<h3 className="font-semibold mb-1">{title}</h3>
					<p className="text-sm">{message}</p>
				</div>
				{onDismiss && (
					<button
						onClick={onDismiss}
						className="ml-4 text-error hover:opacity-70"
						aria-label="Dismiss error"
					>
						<svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				)}
			</div>
		</motion.div>
	);
}


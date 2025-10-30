import { motion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';

interface MetricCardProps {
	label: string;
	value: string | number;
	isPositive?: boolean;
	isNegative?: boolean;
	loading?: boolean;
	className?: string;
}

export function MetricCard({ label, value, isPositive, isNegative, loading, className }: MetricCardProps) {
	const valueClass = cn(
		'text-2xl font-bold',
		isPositive && 'text-success',
		isNegative && 'text-error'
	);

	return (
		<motion.div
			initial={{ opacity: 0, y: 20 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.3 }}
		>
			<Card className={cn('transition-all hover:shadow-md', className)}>
				<CardContent className="p-6">
					<div className="text-sm font-medium text-muted-foreground mb-2">{label}</div>
					{loading ? (
						<Skeleton className="h-8 w-24" />
					) : (
						<div className={valueClass}>{value}</div>
					)}
				</CardContent>
			</Card>
		</motion.div>
	);
}


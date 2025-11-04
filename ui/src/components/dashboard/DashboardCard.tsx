import { Card, CardContent } from '@/components/ui/Card';
import { cn } from '@/lib/utils';

interface DashboardCardProps {
	title: string;
	value: string | number;
	subtitle?: string;
	tab?: string;
	isPositive?: boolean;
	isNegative?: boolean;
	loading?: boolean;
	className?: string;
	onClick?: () => void;
}

export function DashboardCard({ 
	title, 
	value, 
	subtitle, 
	tab,
	isPositive, 
	isNegative, 
	loading, 
	className,
	onClick 
}: DashboardCardProps) {
	const handleClick = () => {
		if (onClick) {
			onClick();
		} else if (tab) {
			// Use custom event to communicate with App component
			window.dispatchEvent(new CustomEvent('navigate-tab', { detail: tab }));
		}
	};

	const valueClass = cn(
		'text-2xl font-bold',
		isPositive && 'text-success',
		isNegative && 'text-error'
	);

	const isClickable = !!tab || !!onClick;

	return (
		<Card 
			className={cn(
				'transition-all',
				isClickable && 'cursor-pointer hover:shadow-lg hover:scale-[1.02]',
				className
			)}
			onClick={isClickable ? handleClick : undefined}
		>
			<CardContent className="p-4">
				<div className="text-xs font-medium text-muted-foreground mb-1">{title}</div>
				{loading ? (
					<div className="h-8 w-24 bg-muted animate-pulse rounded" />
				) : (
					<>
						<div className={valueClass}>{value}</div>
						{subtitle && (
							<div className="text-xs text-muted-foreground mt-1">{subtitle}</div>
						)}
					</>
				)}
			</CardContent>
		</Card>
	);
}


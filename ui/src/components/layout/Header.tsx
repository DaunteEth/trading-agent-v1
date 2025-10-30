import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';

interface HeaderProps {
	connected: boolean;
	onRefresh?: () => void;
	activeTab: string;
	onTabChange: (tab: string) => void;
}

const tabs = [
	{ id: 'live', label: 'LIVE' },
	{ id: 'trades', label: 'TRADES' },
	{ id: 'markets', label: 'MARKETS' },
	{ id: 'strategy', label: 'STRATEGY' },
	{ id: 'config', label: 'CONFIG' },
];

export function Header({ connected, onRefresh, activeTab, onTabChange }: HeaderProps) {
	return (
		<header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
			<div className="container flex h-12 items-center justify-between px-3">
				<div className="flex items-center gap-4">
					<h1 className="text-lg font-bold gradient-text whitespace-nowrap">
						Vibe Ai
					</h1>
					
					{/* Integrated Navigation */}
					<nav className="flex items-center gap-1">
						{tabs.map((tab) => (
							<Button
								key={tab.id}
								variant={activeTab === tab.id ? 'primary' : 'ghost'}
								size="xs"
								className={`h-7 px-3 text-xs font-medium transition-all ${
									activeTab === tab.id 
										? 'bg-gradient-primary text-white' 
										: 'text-muted-foreground hover:text-foreground'
								}`}
								onClick={() => onTabChange(tab.id)}
							>
								{tab.label}
							</Button>
						))}
					</nav>
				</div>
				
				<div className="flex items-center gap-3">
					<div className="flex items-center gap-1.5">
						<motion.div
							className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-success' : 'bg-error'}`}
							animate={{
								opacity: connected ? [1, 0.5, 1] : [0.5, 1, 0.5],
							}}
							transition={{
								duration: 2,
								repeat: Infinity,
								ease: 'easeInOut',
							}}
						/>
						<span className="text-xs text-muted-foreground">
							{connected ? 'Live' : 'Offline'}
						</span>
					</div>
					{onRefresh && (
						<Button
							variant="ghost"
							size="xs"
							className="h-6 px-2"
							onClick={onRefresh}
							aria-label="Refresh data"
						>
							<svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
								<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
							</svg>
						</Button>
					)}
				</div>
			</div>
		</header>
	);
}


import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { useQuery, useAction } from 'convex/react';
import { api } from '@/lib/convex';
import { useState, useEffect } from 'react';

interface HeaderProps {
	connected: boolean;
	onRefresh?: () => void;
	activeTab: string;
	onTabChange: (tab: string) => void;
	sidebarOpen: boolean;
	onToggleSidebar: () => void;
}

const tabs = [
	{ id: 'live', label: 'LIVE' },
	{ id: 'trades', label: 'TRADES' },
	{ id: 'markets', label: 'MARKETS' },
	{ id: 'strategy', label: 'STRATEGY' },
	{ id: 'rules', label: 'RULES' },
	{ id: 'backtesting', label: 'BACKTESTING' },
];

export function Header({ connected, onRefresh, activeTab, onTabChange, sidebarOpen, onToggleSidebar }: HeaderProps) {
	const [isStarting, setIsStarting] = useState(false);
	const [isStopping, setIsStopping] = useState(false);
	const [isStoppingAll, setIsStoppingAll] = useState(false);
	const [processStatus, setProcessStatus] = useState<{ isRunning: boolean; message: string } | null>(null);
	
	const botState = useQuery(api.botControl.state.getBotControlState, {});
	const startBot = useAction(api.botControl.actions.startBot);
	const stopBot = useAction(api.botControl.actions.stopBot);
	const stopAllInstances = useAction(api.botControl.stopAllInstances.stopAllInstances);
	const checkProcess = useAction(api.botControl.checkProcess.checkProcess);
	
	// Handle loading state - botState can be undefined (loading) or null (no state exists)
	const isLoading = botState === undefined;
	const isRunning = botState?.isRunning ?? false;
	
	// Check actual process status every 5 seconds
	useEffect(() => {
		const checkProcessStatus = async () => {
			try {
				const status = await checkProcess();
				setProcessStatus({
					isRunning: status.isRunning,
					message: status.message,
				});
			} catch (err) {
				// Silently fail if action not deployed yet - will work after deployment
				if (err instanceof Error && err.message.includes('Could not find')) {
					setProcessStatus({
						isRunning: false,
						message: 'Process check not available',
					});
				} else {
					console.error('Failed to check process:', err);
				}
			}
		};
		
		checkProcessStatus();
		const interval = setInterval(checkProcessStatus, 5000);
		return () => clearInterval(interval);
	}, [checkProcess]);
	
	const handleStart = async () => {
		if (isStarting || isLoading) return;
		setIsStarting(true);
		try {
			const result = await startBot();
			if (result.success) {
				console.log(`[Header] Bot started - Session: ${result.sessionId}`);
				// Convex useQuery will automatically refresh botState
			} else {
				console.error('[Header] Start bot returned success=false');
				alert('Failed to start bot: Server returned failure');
			}
		} catch (err) {
			console.error('[Header] Failed to start bot:', err);
			const errorMessage = err instanceof Error ? err.message : String(err);
			alert(`Failed to start bot: ${errorMessage}`);
		} finally {
			setIsStarting(false);
		}
	};
	
	const handleStop = async () => {
		if (isStopping) return;
		setIsStopping(true);
		try {
			const result = await stopBot();
			if (result.success) {
				console.log('[Header] Bot stopped');
				// Convex useQuery will automatically refresh botState
			} else {
				console.error('[Header] Stop bot returned success=false');
				alert('Failed to stop bot: Server returned failure');
			}
		} catch (err) {
			console.error('[Header] Failed to stop bot:', err);
			const errorMessage = err instanceof Error ? err.message : String(err);
			alert(`Failed to stop bot: ${errorMessage}`);
		} finally {
			setIsStopping(false);
		}
	};
	
	const handleStopAll = async () => {
		if (isStoppingAll) return; // Prevent double-clicks
		setIsStoppingAll(true);
		try {
			const result = await stopAllInstances();
			if (result.success) {
				console.log(`[Header] Fixed mismatch - Stopped ${result.killedProcesses} process(es), synced Convex state`);
				// Force refresh botState after a short delay to ensure UI updates
				setTimeout(() => {
					// useQuery will automatically refresh
				}, 500);
			} else {
				console.error('[Header] Failed to stop all instances:', result.message);
				alert(`Failed to fix mismatch: ${result.message}`);
			}
		} catch (err) {
			console.error('[Header] Failed to stop all instances:', err);
			const errorMessage = err instanceof Error ? err.message : String(err);
			alert(`Failed to fix mismatch: ${errorMessage}`);
		} finally {
			setIsStoppingAll(false);
		}
	};
	
	// Determine actual status: process running AND flag set
	// Note: processStatus might be null initially, so we only check mismatch if we have both values
	const actualRunning = isRunning && (processStatus?.isRunning ?? false);
	
	// Mismatch occurs when:
	// 1. Convex says running but process not running (UI started but process crashed/stopped)
	// 2. Process running but Convex says stopped AND process has no heartbeat (stale/old process)
	// NOTE: If process is running but Convex says stopped, that's OK - process is just paused
	// Only show mismatch if Convex says running but process is actually dead
	const processMismatch = processStatus !== null && 
		botState !== undefined && // Ensure we have Convex state
		isRunning === true && // Convex says running
		processStatus.isRunning === false; // But process check says not running
	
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
				{/* Bot Control - Inline */}
				<div className="flex items-center gap-2 px-2 py-1 bg-muted/50 rounded-md">
					<div className={`h-1.5 w-1.5 rounded-full ${
						actualRunning 
							? 'bg-success animate-pulse' 
							: processMismatch 
								? 'bg-warning animate-pulse' 
								: 'bg-muted'
					}`} />
					<span className="text-xs font-medium">
						{actualRunning 
							? 'Running' 
							: processMismatch 
								? 'Mismatch' 
								: 'Stopped'}
					</span>
					{processMismatch && (
						<Button
							variant="outline"
							size="xs"
							onClick={handleStopAll}
							disabled={isStoppingAll}
							className="h-5 px-1.5 text-[9px] border-warning text-warning"
							title="Stop all instances and fix mismatch"
						>
							Fix
						</Button>
					)}
					{!isRunning ? (
						<Button
							variant="primary"
							size="xs"
							onClick={handleStart}
							disabled={isStarting || isLoading}
							className="h-6 px-2 text-[10px]"
							title={isLoading ? "Loading..." : "Start bot trading"}
						>
							{isStarting ? 'Starting...' : isLoading ? '...' : 'Start'}
						</Button>
					) : (
						<>
							<Button
								variant="outline"
								size="xs"
								onClick={handleStop}
								disabled={isStopping || isLoading}
								className="h-6 px-2 text-[10px] border-error text-error hover:bg-error hover:text-white"
								title="Stop bot trading"
							>
								{isStopping ? 'Stopping...' : 'Stop'}
							</Button>
							<Button
								variant="outline"
								size="xs"
								onClick={handleStopAll}
								disabled={isStoppingAll || isLoading}
								className="h-6 px-1.5 text-[9px] border-error/50 text-error/70 hover:bg-error/10"
								title="Stop all bot instances"
							>
								Stop All
							</Button>
						</>
					)}
				</div>
				{/* Sidebar toggle */}
				<Button
					variant="ghost"
					size="xs"
					onClick={onToggleSidebar}
					className="h-6 px-2"
					aria-label={sidebarOpen ? 'Close chat' : 'Open chat'}
				>
					{sidebarOpen ? (
						<svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
						</svg>
					) : (
						<svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
						</svg>
					)}
				</Button>
				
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


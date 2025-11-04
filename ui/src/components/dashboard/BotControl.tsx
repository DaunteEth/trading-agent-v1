import { useState } from 'react';
import { useQuery } from 'convex/react';
import { useAction } from 'convex/react';
import { api } from '@/lib/convex';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

export function BotControl() {
	const [isStarting, setIsStarting] = useState(false);
	const [isStopping, setIsStopping] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const botState = useQuery(api.botControl.state.getBotControlState, {});
	const startBot = useAction(api.botControl.actions.startBot);
	const stopBot = useAction(api.botControl.actions.stopBot);

	const isRunning = botState?.isRunning ?? false;

	const handleStart = async () => {
		setIsStarting(true);
		setError(null);
		try {
			const result = await startBot();
			if (!result.success) {
				setError('Failed to start bot');
			}
		} catch (err) {
			console.error('Failed to start bot:', err);
			setError(err instanceof Error ? err.message : 'Failed to start bot');
		} finally {
			setIsStarting(false);
		}
	};

	const handleStop = async () => {
		setIsStopping(true);
		setError(null);
		try {
			const result = await stopBot();
			if (!result.success) {
				setError('Failed to stop bot');
			}
		} catch (err) {
			console.error('Failed to stop bot:', err);
			setError(err instanceof Error ? err.message : 'Failed to stop bot');
		} finally {
			setIsStopping(false);
		}
	};

	const sessionDuration = botState?.startedAt
		? Math.floor((Date.now() - botState.startedAt) / 1000 / 60)
		: 0;

	return (
		<Card className="border-0 shadow-none">
			<CardHeader className="pb-2">
				<CardTitle className="text-base font-medium">Bot Control</CardTitle>
			</CardHeader>
			<CardContent className="pt-2 pb-4">
				{error && (
					<div className="mb-2 text-xs text-error bg-error/10 p-2 rounded">
						{error}
					</div>
				)}
				<div className="flex items-center justify-between gap-4">
					<div className="flex items-center gap-3">
						<div className={`h-2 w-2 rounded-full ${isRunning ? 'bg-success animate-pulse' : 'bg-muted'}`} />
						<div className="text-sm">
							<div className="font-medium">{isRunning ? 'Running' : 'Stopped'}</div>
							{isRunning && sessionDuration > 0 && (
								<div className="text-xs text-muted-foreground">
									{sessionDuration} min
								</div>
							)}
						</div>
					</div>
					<div className="flex gap-2">
						{!isRunning ? (
							<Button
								variant="primary"
								size="sm"
								onClick={handleStart}
								disabled={isStarting || botState === undefined}
								className="min-w-[80px]"
							>
								{isStarting ? 'Starting...' : 'Start'}
							</Button>
						) : (
							<Button
								variant="outline"
								size="sm"
								onClick={handleStop}
								disabled={isStopping}
								className="min-w-[80px] border-error text-error hover:bg-error hover:text-white"
							>
								{isStopping ? 'Stopping...' : 'Stop'}
							</Button>
						)}
					</div>
				</div>
				{botState?.sessionId && (
					<div className="mt-2 text-xs text-muted-foreground font-mono">
						Session: {botState.sessionId.slice(-8)}
					</div>
				)}
			</CardContent>
		</Card>
	);
}

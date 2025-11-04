import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AppLayout } from '@/components/layout/AppLayout';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LiveDashboard } from '@/pages/LiveDashboard';
import { TradesPage } from '@/pages/TradesPage';
import { MarketsPage} from '@/pages/MarketsPage';
import { StrategyPage } from '@/pages/StrategyPage';
import { RulesPage } from '@/pages/RulesPage';
import { BacktestingPage } from '@/pages/BacktestingPage';

function App() {
	// Check connection by attempting a simple query
	const _healthCheck = useQuery(api.botState.getLatest.getLatest, {});
	const connected = _healthCheck !== undefined; // If query returns (even null), we're connected
	
	const [activeTab, setActiveTab] = useState('live');
	const [errorBanner, setErrorBanner] = useState<{ title: string; message: string } | null>(null);

	// Listen for tab navigation events from dashboard cards
	useEffect(() => {
		const handleNavigateTab = (event: CustomEvent<string>) => {
			setActiveTab(event.detail);
		};
		
		window.addEventListener('navigate-tab', handleNavigateTab as EventListener);
		return () => {
			window.removeEventListener('navigate-tab', handleNavigateTab as EventListener);
		};
	}, []);

	const handleRefresh = () => {
		window.location.reload();
	};

	const renderTabContent = () => {
		switch (activeTab) {
			case 'live':
				return <LiveDashboard />;
			case 'trades':
				return <TradesPage />;
			case 'markets':
				return <MarketsPage />;
			case 'strategy':
				return <StrategyPage />;
			case 'rules':
				return <RulesPage />;
			case 'backtesting':
				return <BacktestingPage />;
			default:
				return <LiveDashboard />;
		}
	};

	return (
		<AppLayout
			connected={connected}
			onRefresh={handleRefresh}
			activeTab={activeTab}
			onTabChange={setActiveTab}
		>
			{errorBanner && (
				<div className="container mx-auto px-4 py-4">
					<ErrorBanner
						title={errorBanner.title}
						message={errorBanner.message}
						onDismiss={() => setErrorBanner(null)}
					/>
				</div>
			)}

			<AnimatePresence mode="wait">
				<motion.div
					key={activeTab}
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: -20 }}
					transition={{ duration: 0.2 }}
				>
					<ErrorBoundary>
						{renderTabContent()}
					</ErrorBoundary>
				</motion.div>
			</AnimatePresence>
		</AppLayout>
	);
}

export default App;

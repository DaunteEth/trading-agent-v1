import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Header } from '@/components/layout/Header';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { useQuery } from 'convex/react';
import { api } from '@/lib/convex';
import { LiveDashboard } from '@/pages/LiveDashboard';
import { TradesPage } from '@/pages/TradesPage';
import { MarketsPage } from '@/pages/MarketsPage';
import { StrategyPage } from '@/pages/StrategyPage';
import { ConfigPage } from '@/pages/ConfigPage';

function App() {
	// Check connection by attempting a simple query
	const _healthCheck = useQuery(api.botState.getLatest.getLatest, {});
	const connected = _healthCheck !== undefined; // If query returns (even null), we're connected
	
	const [activeTab, setActiveTab] = useState('live');
	const [errorBanner, setErrorBanner] = useState<{ title: string; message: string } | null>(null);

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
			case 'config':
				return <ConfigPage />;
			default:
				return <LiveDashboard />;
		}
	};

	return (
		<div className="min-h-screen bg-background text-foreground">
			<Header 
				connected={connected} 
				onRefresh={handleRefresh}
				activeTab={activeTab}
				onTabChange={setActiveTab}
			/>
			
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
					className="overflow-y-auto"
					style={{ maxHeight: 'calc(100vh - 64px)' }}
				>
					{renderTabContent()}
				</motion.div>
			</AnimatePresence>
		</div>
	);
}

export default App;

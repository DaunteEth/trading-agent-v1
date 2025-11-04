import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { Header } from './Header';
import { EnhancedTickerBar } from '../dashboard/EnhancedTickerBar';
import { ChatSidebar } from '../chat/ChatSidebar';

interface AppLayoutContextType {
	isSidebarOpen: boolean;
	toggleSidebar: () => void;
	openChatWith: (message: string) => void;
}

const AppLayoutContext = createContext<AppLayoutContextType | null>(null);

export function useAppLayout() {
	const context = useContext(AppLayoutContext);
	if (!context) {
		throw new Error('useAppLayout must be used within AppLayout');
	}
	return context;
}

interface AppLayoutProps {
	children: ReactNode;
	connected: boolean;
	onRefresh: () => void;
	activeTab: string;
	onTabChange: (tab: string) => void;
}

export function AppLayout({ children, connected, onRefresh, activeTab, onTabChange }: AppLayoutProps) {
	const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
		if (typeof window !== 'undefined') {
			return localStorage.getItem('sidebarOpen') === 'true';
		}
		return false;
	});

	const [chatMessage, setChatMessage] = useState<string | null>(null);

	const toggleSidebar = () => {
		setIsSidebarOpen((prev) => {
			const newState = !prev;
			if (typeof window !== 'undefined') {
				localStorage.setItem('sidebarOpen', String(newState));
			}
			return newState;
		});
	};

	const openChatWith = (message: string) => {
		setChatMessage(message);
		if (!isSidebarOpen) {
			setIsSidebarOpen(true);
			if (typeof window !== 'undefined') {
				localStorage.setItem('sidebarOpen', 'true');
			}
		}
	};

	// Clear chat message after it's been used
	useEffect(() => {
		if (chatMessage && isSidebarOpen) {
			const timer = setTimeout(() => setChatMessage(null), 500);
			return () => clearTimeout(timer);
		}
	}, [chatMessage, isSidebarOpen]);

	const contextValue: AppLayoutContextType = {
		isSidebarOpen,
		toggleSidebar,
		openChatWith,
	};

	return (
		<AppLayoutContext.Provider value={contextValue}>
			<div className="flex h-screen overflow-hidden">
				{/* Main content area */}
				<div className="flex-1 flex flex-col min-w-0">
					<Header 
						connected={connected}
						onRefresh={onRefresh}
						activeTab={activeTab}
						onTabChange={onTabChange}
						sidebarOpen={isSidebarOpen} 
						onToggleSidebar={toggleSidebar} 
					/>
					<div className="px-4 py-2 border-b border-border">
						<EnhancedTickerBar />
					</div>
					<main className="flex-1 overflow-y-auto">{children}</main>
				</div>

				{/* Persistent chat sidebar */}
				<ChatSidebar
					isOpen={isSidebarOpen}
					onToggle={toggleSidebar}
					prefillMessage={chatMessage}
				/>
			</div>
		</AppLayoutContext.Provider>
	);
}


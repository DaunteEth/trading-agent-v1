import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { ReactNode } from 'react';

// Get Convex URL from meta tag or environment
function getConvexUrl(): string {
	const metaTag = document.querySelector('meta[name="convex-url"]');
	if (metaTag && metaTag.content) {
		return metaTag.content;
	}
	
	// Fallback: check if it's set in window
	if ((window as any).CONVEX_URL) {
		return (window as any).CONVEX_URL;
	}
	
	// Fallback: use Vite env var
	if (import.meta.env.VITE_CONVEX_URL) {
		return import.meta.env.VITE_CONVEX_URL;
	}
	
	// Final fallback: prompt user (only in dev)
	if (import.meta.env.DEV) {
		const url = prompt('Enter your Convex URL (from .env.local CONVEX_URL):');
		if (url) {
			return url;
		}
	}
	
	throw new Error('CONVEX_URL is required. Set it in the HTML meta tag, window.CONVEX_URL, or VITE_CONVEX_URL');
}

// Initialize singleton Convex client
const convexUrl = getConvexUrl();
const convex = new ConvexReactClient(convexUrl);

export function ConvexClientProvider({ children }: { children: ReactNode }) {
	return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}

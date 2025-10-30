// Main entry point for Vite bundling
// Imports Convex and initializes dashboard

import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api.js';
import './dashboard.js';

// Extract Convex URL from meta tag or use fallback
function getConvexUrl() {
	const metaTag = document.querySelector('meta[name="convex-url"]');
	if (metaTag && metaTag.content) {
		return metaTag.content;
	}
	// Fallback: prompt user for URL
	const url = prompt('Enter your Convex URL (from .env.local CONVEX_URL):');
	if (url) {
		return url;
	}
	throw new Error('CONVEX_URL is required');
}

// Initialize Convex client
function initConvexClient() {
	if (!window.CONVEX_URL) {
		window.CONVEX_URL = getConvexUrl();
	}
	
	const convexClient = new ConvexHttpClient(window.CONVEX_URL);
	
	// Helper function to convert string paths to function references
	function getFunctionRef(path) {
		const parts = path.split(':');
		if (parts.length !== 2) {
			throw new Error(`Invalid function path format: ${path}`);
		}
		const [modulePath, functionName] = parts;
		const moduleParts = modulePath.split('/');
		
		let ref = api.functions;
		for (const part of moduleParts) {
			if (ref[part]) {
				ref = ref[part];
			} else {
				throw new Error(`Function module not found: ${modulePath}`);
			}
		}
		
		if (ref[functionName]) {
			return ref[functionName];
		}
		throw new Error(`Function not found: ${path}`);
	}
	
	// Create a wrapper that supports both string paths and function references
	const convexWrapper = {
		query: async function(pathOrRef, args) {
			const ref = typeof pathOrRef === 'string' ? getFunctionRef(pathOrRef) : pathOrRef;
			return await convexClient.query(ref, args);
		},
		action: async function(pathOrRef, args) {
			const ref = typeof pathOrRef === 'string' ? getFunctionRef(pathOrRef) : pathOrRef;
			return await convexClient.action(ref, args);
		},
		mutation: async function(pathOrRef, args) {
			const ref = typeof pathOrRef === 'string' ? getFunctionRef(pathOrRef) : pathOrRef;
			return await convexClient.mutation(ref, args);
		},
	};
	
	// Expose wrapper to window for dashboard.js
	window.convex = convexWrapper;
	window.convexApi = api;
	
	return convexWrapper;
}

// Initialize when DOM is ready
function init() {
	try {
		initConvexClient();
		
		// Initialize dashboard
		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', () => {
				if (typeof window.initDashboard === 'function') {
					window.initDashboard();
				}
			});
		} else {
			if (typeof window.initDashboard === 'function') {
				window.initDashboard();
			}
		}
	} catch (error) {
		console.error('Failed to initialize Convex:', error);
		if (typeof window.showError === 'function') {
			window.showError('Initialization Error', error.message);
		}
	}
}

// Start initialization
init();


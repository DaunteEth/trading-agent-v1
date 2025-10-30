// Load Convex from local bundle to avoid CORS issues
// This file imports Convex and exposes it to window
import('../../node_modules/convex/dist/esm/browser/index.js').then((convexModule) => {
	window.convex = convexModule;
	if (typeof window.initDashboard === 'function') {
		window.initDashboard();
	}
}).catch((error) => {
	console.error('Failed to load Convex library:', error);
	if (typeof window.showError === 'function') {
		window.showError('Library Load Error', 'Failed to load Convex library: ' + error.message);
	}
});

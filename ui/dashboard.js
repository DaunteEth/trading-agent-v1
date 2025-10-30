// Dashboard JavaScript
// Connects to Convex and displays real-time trading bot data
// Adheres to AGENTS.md and .codex/rules/* conventions

'use strict';

// Global state
let convex = null;
let accountValueChart = null;
let cadenceChart = null;
let currentTimeRange = 'all';
let currentCoinFilter = '';
let tradeSortColumn = 'ts';
let tradeSortDirection = 'desc';
let tradesCursor = null;
let tradesPage = 1;
let allTradesData = [];

// Wait for Convex library to load before initializing
function waitForConvex(maxAttempts = 50, interval = 100) {
	return new Promise((resolve, reject) => {
		let attempts = 0;
		const checkConvex = () => {
			// Check for Convex wrapper (initialized by main.js)
			if (window.convex && typeof window.convex.query === 'function') {
				resolve();
			} else if (attempts >= maxAttempts) {
				reject(new Error('Convex library failed to load after ' + maxAttempts + ' attempts'));
			} else {
				attempts++;
				setTimeout(checkConvex, interval);
			}
		};
		checkConvex();
	});
}

// Initialize dashboard with proper error handling
async function initDashboard() {
	try {
		updateStatus('Connecting...', false);
		
		// Wait for Convex library
		await waitForConvex();
		
		// Verify CONVEX_URL is set
		if (!window.CONVEX_URL) {
			throw new Error('CONVEX_URL is not configured. Please set it in the HTML meta tag or via prompt.');
		}
		
		// Initialize Convex client with error handling
		try {
			// Convex client is already initialized by main.js
			if (window.convex) {
				convex = window.convex;
				updateStatus('Connected', true);
				hideError();
			} else {
				throw new Error('Convex client not available. Make sure main.js is loaded.');
			}
		} catch (error) {
			throw new Error('Failed to initialize Convex client: ' + error.message);
		}
		
		// Update status to connected
		updateStatus('Connected', true);
		
		// Setup event listeners
		setupEventListeners();
		
		// Load initial data
		await loadAllData();
		
		// Start auto-refresh
		startAutoRefresh();
		
	} catch (error) {
		console.error('Dashboard initialization failed:', error);
		showError('Initialization Error', error.message);
		updateStatus('Error', false);
	}
}

// Update connection status indicator
function updateStatus(text, connected) {
	const statusText = document.getElementById('statusText');
	const statusDot = document.getElementById('statusDot');
	
	if (statusText) {
		statusText.textContent = text;
	}
	
	if (statusDot) {
		if (connected) {
			statusDot.classList.add('connected');
		} else {
			statusDot.classList.remove('connected');
		}
	}
}

// Show error banner
function showError(title, details) {
	const banner = document.getElementById('errorBanner');
	const titleEl = banner.querySelector('.error-title');
	const detailsEl = document.getElementById('errorDetails');
	
	if (titleEl) titleEl.textContent = title;
	if (detailsEl) detailsEl.textContent = details;
	banner.classList.add('active');
}

// Hide error banner
function hideError() {
	const banner = document.getElementById('errorBanner');
	banner.classList.remove('active');
}

// Setup event listeners
function setupEventListeners() {
	// Tab navigation
	document.querySelectorAll('.nav-tab').forEach(tab => {
		tab.addEventListener('click', () => {
			const tabName = tab.dataset.tab;
			switchTab(tabName);
		});
	});

	// Time range selector
	document.querySelectorAll('.time-range-btn').forEach(btn => {
		btn.addEventListener('click', () => {
			document.querySelectorAll('.time-range-btn').forEach(b => b.classList.remove('active'));
			btn.classList.add('active');
			currentTimeRange = btn.dataset.range;
			updateChart();
			loadMetrics();
			loadRecentTrades();
		});
	});

	// Coin filter
	const coinFilter = document.getElementById('coinFilter');
	if (coinFilter) {
		coinFilter.addEventListener('change', (e) => {
			currentCoinFilter = e.target.value;
			tradesPage = 1;
			tradesCursor = null;
			loadAllTrades();
		});
	}

	// Cadence coin filter
	const cadenceCoinFilter = document.getElementById('cadenceCoinFilter');
	if (cadenceCoinFilter) {
		cadenceCoinFilter.addEventListener('change', (e) => {
			const coin = e.target.value;
			if (coin) {
				loadCadenceDashboard(coin);
			}
		});
	}

	// Trade table sorting
	document.querySelectorAll('[data-sort]').forEach(th => {
		th.addEventListener('click', () => {
			const column = th.dataset.sort;
			if (tradeSortColumn === column) {
				tradeSortDirection = tradeSortDirection === 'asc' ? 'desc' : 'asc';
			} else {
				tradeSortColumn = column;
				tradeSortDirection = 'desc';
			}
			sortAndDisplayTrades();
		});
	});

	// Pagination
	const prevPageBtn = document.getElementById('prevPageBtn');
	const nextPageBtn = document.getElementById('nextPageBtn');
	if (prevPageBtn) {
		prevPageBtn.addEventListener('click', () => {
			tradesPage = Math.max(1, tradesPage - 1);
			loadAllTrades();
		});
	}
	if (nextPageBtn) {
		nextPageBtn.addEventListener('click', () => {
			tradesPage++;
			loadAllTrades();
		});
	}

	// Close modal on outside click
	const modal = document.getElementById('rationaleModal');
	if (modal) {
		modal.addEventListener('click', (e) => {
		if (e.target.id === 'rationaleModal') {
			closeModal();
		}
	});
	}
}

// Switch tabs
function switchTab(tabName) {
	// Hide all tabs
	document.querySelectorAll('.tab-content').forEach(content => {
		content.style.display = 'none';
	});
	document.querySelectorAll('.nav-tab').forEach(tab => {
		tab.classList.remove('active');
	});

	// Show selected tab
	const tabContent = document.getElementById(`${tabName}-tab`);
	const tabButton = document.querySelector(`[data-tab="${tabName}"]`);
	
	if (tabContent) tabContent.style.display = 'block';
	if (tabButton) tabButton.classList.add('active');

	// Load tab-specific data
	switch (tabName) {
		case 'trades':
		loadAllTrades();
			break;
		case 'markets':
			loadMarkets();
			break;
		case 'config':
		loadConfig();
			break;
		case 'live':
			loadAllData();
			break;
	}
}

// Load all initial data
async function loadAllData() {
	if (!convex) {
		updateStatus('Disconnected', false);
		return;
	}
	
	try {
		updateStatus('Loading...', true);
		await Promise.all([
			loadMetrics(),
			loadRecentTrades(),
			loadPositions(),
			loadPerformanceBreakdown(),
			loadTopTrades(),
			updateChart(),
		]);
		updateStatus('Connected', true);
	} catch (error) {
		console.error('Failed to load all data:', error);
		if (!error.message.includes('Server Error')) {
			showError('Data Load Error', error.message);
		}
		updateStatus('Error', false);
	}
}

// Load performance metrics with error handling
async function loadMetrics() {
	if (!convex) return;
	
	const card = document.getElementById('equityCard');
	if (card) card.classList.add('loading');
	
	try {
		const metrics = await convex.query(window.convexApi?.functions?.dashboard?.getPerformanceMetrics || 'dashboard:getPerformanceMetrics', {
			sinceTs: getTimeRangeTs(),
		});

		updateMetricDisplay('currentEquity', `$${metrics.currentEquity.toFixed(2)}`);
		updateMetricDisplay('realizedPnl', `$${metrics.totalRealizedPnl.toFixed(2)}`, metrics.totalRealizedPnl >= 0);
		updateMetricDisplay('tradeCount', metrics.totalTrades.toString());
		updateMetricDisplay('winRate', `${(metrics.winRate * 100).toFixed(1)}%`);
		updateMetricDisplay('openRisk', `$${metrics.currentOpenRisk.toFixed(2)}`);
		
		if (card) card.classList.remove('loading');
	} catch (error) {
		console.error('Failed to load metrics:', error);
		// Don't show error banner for server errors - just use defaults
		if (!error.message.includes('Server Error')) {
			showError('Metrics Error', 'Failed to load performance metrics: ' + error.message);
		}
		// Set default values
		updateMetricDisplay('currentEquity', '$1000.00');
		updateMetricDisplay('realizedPnl', '$0.00');
		updateMetricDisplay('tradeCount', '0');
		updateMetricDisplay('winRate', '0.0%');
		updateMetricDisplay('openRisk', '$0.00');
		if (card) card.classList.remove('loading');
	} finally {
		if (card) card.classList.remove('loading');
	}
}

// Show skeleton loading rows for tables
function showSkeletonRows(tbodyId, count = 5, colspan = 7) {
	const tbody = document.getElementById(tbodyId);
	if (!tbody) return;
	
	const skeletonHTML = Array(count).fill(0).map(() => 
		`<tr class="skeleton-row">
			<td colspan="${colspan}">
				<div class="skeleton-cell short"></div>
			</td>
		</tr>`
	).join('');
	
	tbody.innerHTML = skeletonHTML;
}

// Load recent trades
async function loadRecentTrades() {
	if (!convex) return;
	
	const tbody = document.getElementById('tradesTableBody');
	if (tbody) showSkeletonRows('tradesTableBody', 5, 7);
	
	try {
		const result = await convex.query(window.convexApi?.functions?.dashboard?.getTradeList || 'dashboard:getTradeList', {
			limit: 20,
			sinceTs: getTimeRangeTs(),
		});

		displayTrades(result.trades, 'tradesTableBody');
	} catch (error) {
		console.error('Failed to load recent trades:', error);
		// Don't show error banner for server errors
		if (!error.message.includes('Server Error')) {
			const tbody = document.getElementById('tradesTableBody');
			if (tbody) {
				tbody.innerHTML = '<tr><td colspan="7">Error loading trades</td></tr>';
			}
		}
		// Show empty state instead
		const tbody = document.getElementById('tradesTableBody');
		if (tbody) {
			tbody.innerHTML = '<tr><td colspan="7">No trades found</td></tr>';
		}
	}
}

// Load all trades with pagination
async function loadAllTrades() {
	if (!convex) return;
	
	const tbody = document.getElementById('allTradesTableBody');
	if (tbody) showSkeletonRows('allTradesTableBody', 5, 7);
	
	try {
		const queryArgs = {
			limit: 50,
		};
		
		if (currentCoinFilter) {
			queryArgs.coin = currentCoinFilter;
		}
		
		if (tradesCursor && tradesPage > 1) {
			queryArgs.cursor = tradesCursor;
		}
		
		const result = await convex.query('dashboard:getTradeList', queryArgs);

		allTradesData = result.trades;
		tradesCursor = result.continueCursor || null;
		
		sortAndDisplayTrades();
		updatePaginationControls(result.isDone);
	} catch (error) {
		console.error('Failed to load all trades:', error);
		if (tbody) {
			tbody.innerHTML = '<tr><td colspan="7">Error loading trades</td></tr>';
		}
	}
}

// Sort and display trades
function sortAndDisplayTrades() {
	const sorted = [...allTradesData].sort((a, b) => {
		let aVal = a[tradeSortColumn];
		let bVal = b[tradeSortColumn];
		
		if (typeof aVal === 'string') {
			aVal = aVal.toLowerCase();
			bVal = bVal.toLowerCase();
		}
		
		if (tradeSortDirection === 'asc') {
			return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
		} else {
			return aVal < bVal ? 1 : aVal > bVal ? -1 : 0;
		}
	});
	
	displayTrades(sorted, 'allTradesTableBody');
}

// Update pagination controls
function updatePaginationControls(isDone) {
	const pagination = document.getElementById('tradesPagination');
	const prevBtn = document.getElementById('prevPageBtn');
	const nextBtn = document.getElementById('nextPageBtn');
	const pageInfo = document.getElementById('pageInfo');
	
	if (pagination) {
		pagination.style.display = 'flex';
	}
	
	if (prevBtn) {
		prevBtn.disabled = tradesPage === 1;
	}
	
	if (nextBtn) {
		nextBtn.disabled = isDone || !tradesCursor;
	}
	
	if (pageInfo) {
		pageInfo.textContent = `Page ${tradesPage}`;
	}
}

// Load positions
async function loadPositions() {
	if (!convex) return;
	
	try {
		const state = await convex.query('botState:getLatest', {});
		
		if (!state || !state.positions) {
			const section = document.getElementById('positionsSection');
			if (section) section.style.display = 'none';
			return;
		}
		
		const positions = Object.entries(state.positions)
			.filter(([_, pos]) => pos.size !== 0)
			.map(([coin, pos]) => ({ coin, ...pos }));
		
		if (positions.length === 0) {
			const section = document.getElementById('positionsSection');
			if (section) section.style.display = 'none';
			return;
		}
		
		const grid = document.getElementById('positionsGrid');
		const section = document.getElementById('positionsSection');
		
		if (section) section.style.display = 'block';
		
		if (grid) {
			grid.innerHTML = positions.map(pos => {
				const markPrice = state.markPrices?.[pos.coin] || pos.avgEntryPrice;
				const unrealizedPnl = (markPrice - pos.avgEntryPrice) * pos.size;
				const unrealizedPnlClass = unrealizedPnl >= 0 ? 'positive' : 'negative';
				const unrealizedPnlText = unrealizedPnl >= 0 ? `+$${unrealizedPnl.toFixed(2)}` : `-$${Math.abs(unrealizedPnl).toFixed(2)}`;
				
				return `
					<div class="position-card">
						<div class="position-card-header">
							<span class="position-coin">${pos.coin}</span>
							<span class="position-size">${pos.size.toFixed(4)}</span>
						</div>
						<div class="position-metrics">
							<div>
								<span class="performance-label">Entry Price:</span>
								<span class="performance-value">$${pos.avgEntryPrice.toFixed(2)}</span>
							</div>
							<div>
								<span class="performance-label">Mark Price:</span>
								<span class="performance-value">$${markPrice.toFixed(2)}</span>
							</div>
							<div>
								<span class="performance-label">Unrealized P&L:</span>
								<span class="performance-value ${unrealizedPnlClass}">${unrealizedPnlText}</span>
							</div>
							<div>
								<span class="performance-label">Stop:</span>
								<span class="performance-value">${pos.stopPrice ? '$' + pos.stopPrice.toFixed(2) : 'N/A'}</span>
							</div>
							<div>
								<span class="performance-label">Target:</span>
								<span class="performance-value">${pos.targetPrice ? '$' + pos.targetPrice.toFixed(2) : 'N/A'}</span>
							</div>
							<div>
								<span class="performance-label">Notional:</span>
								<span class="performance-value">$${(pos.size * markPrice).toFixed(2)}</span>
							</div>
						</div>
					</div>
				`;
			}).join('');
		}
	} catch (error) {
		console.error('Failed to load positions:', error);
		const section = document.getElementById('positionsSection');
		if (section) section.style.display = 'none';
	}
}

// Load top trades (best win, worst loss)
async function loadTopTrades() {
	if (!convex) return;
	
	try {
		const result = await convex.query(window.convexApi?.functions?.dashboard?.getTradeList || 'dashboard:getTradeList', {
			limit: 1000,
			sinceTs: getTimeRangeTs(),
		});

		const trades = result.trades || [];
		
		// Find best win and worst loss
		let bestWin = null;
		let worstLoss = null;
		
		for (const trade of trades) {
			const pnl = trade.realizedPnl || 0;
			
			if (pnl > 0 && (!bestWin || pnl > bestWin.realizedPnl)) {
				bestWin = trade;
			}
			
			if (pnl < 0 && (!worstLoss || pnl < worstLoss.realizedPnl)) {
				worstLoss = trade;
			}
		}
		
		// Display best win
		const topWinValue = document.getElementById('topWinValue');
		const topWinDetails = document.getElementById('topWinDetails');
		
		if (bestWin) {
			if (topWinValue) {
				topWinValue.textContent = `+$${bestWin.realizedPnl.toFixed(2)}`;
				topWinValue.classList.add('positive');
			}
			if (topWinDetails) {
				const time = new Date(bestWin.ts).toLocaleString();
				topWinDetails.innerHTML = `
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Coin:</span>
						<span class="top-trade-detail-value">${bestWin.coin}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Side:</span>
						<span class="top-trade-detail-value">${bestWin.side.toUpperCase()}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Size:</span>
						<span class="top-trade-detail-value">${bestWin.size.toFixed(4)}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Price:</span>
						<span class="top-trade-detail-value">$${bestWin.fillPrice.toFixed(2)}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Time:</span>
						<span class="top-trade-detail-value">${time}</span>
					</div>
				`;
			}
		} else {
			if (topWinValue) {
				topWinValue.textContent = '-';
			}
			if (topWinDetails) {
				topWinDetails.innerHTML = '<div class="top-trade-empty">No winning trades yet</div>';
			}
		}
		
		// Display worst loss
		const topLossValue = document.getElementById('topLossValue');
		const topLossDetails = document.getElementById('topLossDetails');
		
		if (worstLoss) {
			if (topLossValue) {
				topLossValue.textContent = `$${worstLoss.realizedPnl.toFixed(2)}`;
				topLossValue.classList.add('negative');
			}
			if (topLossDetails) {
				const time = new Date(worstLoss.ts).toLocaleString();
				topLossDetails.innerHTML = `
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Coin:</span>
						<span class="top-trade-detail-value">${worstLoss.coin}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Side:</span>
						<span class="top-trade-detail-value">${worstLoss.side.toUpperCase()}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Size:</span>
						<span class="top-trade-detail-value">${worstLoss.size.toFixed(4)}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Price:</span>
						<span class="top-trade-detail-value">$${worstLoss.fillPrice.toFixed(2)}</span>
					</div>
					<div class="top-trade-detail-row">
						<span class="top-trade-detail-label">Time:</span>
						<span class="top-trade-detail-value">${time}</span>
					</div>
				`;
			}
		} else {
			if (topLossValue) {
				topLossValue.textContent = '-';
			}
			if (topLossDetails) {
				topLossDetails.innerHTML = '<div class="top-trade-empty">No losing trades yet</div>';
			}
		}
	} catch (error) {
		console.error('Failed to load top trades:', error);
		// Don't show error banner for server errors
		if (!error.message.includes('Server Error')) {
			console.warn('Top trades loading failed:', error.message);
		}
	}
}

// Load performance breakdown by coin
async function loadPerformanceBreakdown() {
	if (!convex) return;
	
	try {
		const metrics = await convex.query('dashboard:getPerformanceMetrics', {
			sinceTs: getTimeRangeTs(),
		});
		
		// Get trades for breakdown
		const tradesResult = await convex.query('dashboard:getTradeList', {
			limit: 1000,
			sinceTs: getTimeRangeTs(),
		});
		
		// Group by coin
		const coinStats = {};
		tradesResult.trades.forEach(trade => {
			if (!coinStats[trade.coin]) {
				coinStats[trade.coin] = {
					trades: 0,
					wins: 0,
					losses: 0,
					totalPnl: 0,
				};
			}
			
			coinStats[trade.coin].trades++;
			if (trade.realizedPnl > 0) {
				coinStats[trade.coin].wins++;
			} else if (trade.realizedPnl < 0) {
				coinStats[trade.coin].losses++;
			}
			coinStats[trade.coin].totalPnl += trade.realizedPnl || 0;
		});
		
		const breakdown = document.getElementById('performanceBreakdown');
		if (breakdown && Object.keys(coinStats).length > 0) {
			breakdown.style.display = 'grid';
			breakdown.innerHTML = Object.entries(coinStats).map(([coin, stats]) => {
				const winRate = stats.trades > 0 ? (stats.wins / stats.trades * 100) : 0;
				const pnlClass = stats.totalPnl >= 0 ? 'positive' : 'negative';
				
				return `
					<div class="performance-card">
						<div class="performance-card-title">${coin}</div>
						<div class="performance-metric">
							<span class="performance-label">Total Trades:</span>
							<span class="performance-value">${stats.trades}</span>
						</div>
						<div class="performance-metric">
							<span class="performance-label">Wins:</span>
							<span class="performance-value">${stats.wins}</span>
						</div>
						<div class="performance-metric">
							<span class="performance-label">Losses:</span>
							<span class="performance-value">${stats.losses}</span>
						</div>
						<div class="performance-metric">
							<span class="performance-label">Win Rate:</span>
							<span class="performance-value">${winRate.toFixed(1)}%</span>
						</div>
						<div class="performance-metric">
							<span class="performance-label">Total P&L:</span>
							<span class="performance-value ${pnlClass}">${stats.totalPnl >= 0 ? '+' : ''}$${stats.totalPnl.toFixed(2)}</span>
						</div>
					</div>
				`;
			}).join('');
		} else if (breakdown) {
			breakdown.style.display = 'none';
		}
	} catch (error) {
		console.error('Failed to load performance breakdown:', error);
	}
}

// Load markets data
async function loadMarkets() {
	if (!convex) return;
	
	await Promise.all([
		loadTickers(),
		loadAgentRuns(),
	]);
}

// Load tickers
async function loadTickers() {
	if (!convex) return;
	
	try {
		const tickers = await convex.query('tickers:listTickers', {});
		
		const grid = document.getElementById('tickerGrid');
		const coinFilter = document.getElementById('coinFilter');
		const cadenceCoinFilter = document.getElementById('cadenceCoinFilter');
		
		if (grid) {
			grid.innerHTML = tickers.map(ticker => {
				const statusClass = ticker.active ? 'active' : 'inactive';
				const statusText = ticker.active ? 'Active' : 'Inactive';
				
				return `
					<div class="ticker-card">
						<div class="ticker-header">
							<span class="ticker-name">${ticker.displayName || ticker.symbol}</span>
							<span class="ticker-status ${statusClass}">${statusText}</span>
						</div>
						<div style="font-size: 0.875rem; color: #666; margin-top: 0.5rem;">
							<div>Symbol: ${ticker.symbol}</div>
							<div>Hyperliquid: ${ticker.hyperliquidSymbol}</div>
							<div>Trading: ${ticker.allowTrading ? 'Yes' : 'No'}</div>
							<div>Listed: ${ticker.listed ? 'Yes' : 'No'}</div>
						</div>
					</div>
				`;
			}).join('');
		}
		
		// Update coin filters
		const uniqueCoins = [...new Set(tickers.map(t => t.symbol))].sort();
		if (coinFilter) {
			const currentValue = coinFilter.value;
			coinFilter.innerHTML = '<option value="">All Coins</option>' + 
				uniqueCoins.map(coin => `<option value="${coin}">${coin}</option>`).join('');
			coinFilter.value = currentValue;
		}
		
		if (cadenceCoinFilter) {
			const currentValue = cadenceCoinFilter.value;
			cadenceCoinFilter.innerHTML = '<option value="">Select Coin</option>' + 
				uniqueCoins.map(coin => `<option value="${coin}">${coin}</option>`).join('');
			cadenceCoinFilter.value = currentValue;
		}
	} catch (error) {
		console.error('Failed to load tickers:', error);
		const grid = document.getElementById('tickerGrid');
		if (grid) {
			grid.innerHTML = '<div>Error loading tickers</div>';
		}
	}
}

// Load cadence dashboard
async function loadCadenceDashboard(coin) {
	if (!convex || !coin) return;
	
	try {
		const dashboard = await convex.query('cadence:getCadenceDashboard', {
			coin: coin,
			lookbackMs: 60 * 60 * 1000, // 1 hour
		});
		
		const ctx = document.getElementById('cadenceChart');
		if (!ctx) return;
		
		const existingChart = Chart.getChart(ctx);
		if (existingChart) {
			existingChart.destroy();
		}
		
		cadenceChart = new Chart(ctx, {
			type: 'bar',
			data: {
				labels: ['High Cadence', 'Medium Cadence'],
				datasets: [
					{
						label: 'Decisions',
						data: [dashboard.high.decisions, dashboard.medium.decisions],
						backgroundColor: '#16a34a',
					},
					{
						label: 'Holds',
						data: [dashboard.high.holds, dashboard.medium.holds],
						backgroundColor: '#666',
					},
				],
			},
			options: {
				responsive: true,
				maintainAspectRatio: true,
				aspectRatio: 2, /* Bar chart aspect ratio */
				plugins: {
					legend: {
						display: true,
					},
					tooltip: {
						callbacks: {
							afterLabel: function(context) {
								const cadence = context.datasetIndex === 0 ? 'high' : 'medium';
								const data = dashboard[cadence];
								return [
									`Backpressure: ${data.backpressure.level}`,
									`Avg Queue: ${data.backpressure.avgQueueLength.toFixed(1)}`,
									`Avg Drops: ${data.backpressure.avgDrops.toFixed(2)}`,
								];
							},
						},
					},
				},
				scales: {
					y: {
						beginAtZero: true,
					},
				},
			},
		});
	} catch (error) {
		console.error('Failed to load cadence dashboard:', error);
	}
}

// Load agent runs
async function loadAgentRuns() {
	if (!convex) return;
	
	try {
		const runs = await convex.query('agents:getAgentRuns', {
			limit: 50,
		});
		
		const tbody = document.getElementById('agentRunsTableBody');
		if (tbody) {
			if (runs.length === 0) {
				tbody.innerHTML = '<tr><td colspan="5">No agent runs found</td></tr>';
				return;
			}
			
			tbody.innerHTML = runs.map(run => {
				const date = new Date(run.timestamp);
				let snapshot;
				try {
					snapshot = JSON.parse(run.snapshot);
				} catch {
					snapshot = {};
				}
				
				const cadence = snapshot.cadence || 'unknown';
				const decision = run.rationale.includes('BUY') ? 'BUY' : 
					run.rationale.includes('SELL') ? 'SELL' : 'HOLD';
				const decisionClass = decision === 'BUY' ? 'buy' : 
					decision === 'SELL' ? 'sell' : 'hold';
				
				const rationalePreview = run.rationale.substring(0, 60) + (run.rationale.length > 60 ? '...' : '');
				
				return `
					<tr>
						<td>${date.toLocaleString()}</td>
						<td>${run.coin}</td>
						<td>${cadence}</td>
						<td><span class="badge ${decisionClass}">${decision}</span></td>
						<td>
							<a href="#" onclick="showRationale('${run.rationale.replace(/'/g, "\\'")}'); return false;" style="color: #1a1a1a;">
								${rationalePreview}
							</a>
						</td>
					</tr>
				`;
			}).join('');
		}
	} catch (error) {
		console.error('Failed to load agent runs:', error);
		const tbody = document.getElementById('agentRunsTableBody');
		if (tbody) {
			tbody.innerHTML = '<tr><td colspan="5">Error loading agent runs</td></tr>';
		}
	}
}

// Load config
async function loadConfig() {
	if (!convex) return;
	
	try {
		const config = await convex.query('dashboard:getBotConfig', {});
		
		const configHtml = `
			<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.5rem;">
				<div class="performance-card">
					<div class="performance-card-title">Strategy Parameters</div>
					<div class="performance-metric">
						<span class="performance-label">Volatility Floor:</span>
						<span class="performance-value">${config.strategy.volatilityFloor}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Min Risk/Reward:</span>
						<span class="performance-value">${config.strategy.minRiskReward}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Min Lot Size:</span>
						<span class="performance-value">${config.strategy.minLotSize}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Min Samples:</span>
						<span class="performance-value">${config.strategy.minSamples}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Support Percentile:</span>
						<span class="performance-value">${config.strategy.supportPercentile}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Resistance Percentile:</span>
						<span class="performance-value">${config.strategy.resistancePercentile}</span>
					</div>
				</div>
				<div class="performance-card">
					<div class="performance-card-title">Risk Parameters</div>
					<div class="performance-metric">
						<span class="performance-label">Max Open Risk Fraction:</span>
						<span class="performance-value">${config.risk.maxOpenRiskFraction}</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Max Notional:</span>
						<span class="performance-value">$${config.risk.maxNotional}</span>
					</div>
				</div>
				<div class="performance-card">
					<div class="performance-card-title">Cadence</div>
					<div class="performance-metric">
						<span class="performance-label">High:</span>
						<span class="performance-value">${config.cadence.high}ms</span>
					</div>
					<div class="performance-metric">
						<span class="performance-label">Medium:</span>
						<span class="performance-value">${config.cadence.medium}ms</span>
					</div>
				</div>
				<div class="performance-card">
					<div class="performance-card-title">Starting Balance</div>
					<div class="performance-metric">
						<span class="performance-label">Paper Balance:</span>
						<span class="performance-value">$${config.paperStartingBalance}</span>
					</div>
				</div>
			</div>
		`;
		
		document.getElementById('configContent').innerHTML = configHtml;
	} catch (error) {
		console.error('Failed to load config:', error);
		document.getElementById('configContent').innerHTML = '<p>Error loading configuration: ' + error.message + '</p>';
	}
}

// Update chart
async function updateChart() {
	if (!convex) return;
	
	const container = document.getElementById('accountValueChartContainer');
	if (container) container.classList.add('loading');
	
	try {
		// Use string path - ensure it works even if API structure is different
		let result;
		try {
			result = await convex.query('dashboard:getAccountValueHistory', {
				limit: 500,
				sinceTs: getTimeRangeTs(),
			});
		} catch (error) {
			console.error('Chart query failed, using fallback:', error);
			// Fallback: create empty result with starting balance
			result = { data: [] };
		}

		let sortedData = result.data && result.data.length > 0 ? result.data.sort((a, b) => a.timestamp - b.timestamp) : [];
		
		// If no data, create initial point with starting balance
		if (sortedData.length === 0) {
			const startingBalance = 1000;
			sortedData = [{
				timestamp: Date.now(),
				equity: startingBalance,
				balance: startingBalance,
				openRisk: 0,
				realizedPnl: 0,
			}];
		}

		// Ensure chart container is visible
		if (container) {
			container.style.display = 'block';
		}

		if (!accountValueChart) {
			const ctx = document.getElementById('accountValueChart');
			if (!ctx) return;
			
			accountValueChart = new Chart(ctx, {
				type: 'line',
				data: {
					labels: [],
					datasets: [
						{
							label: 'Equity',
							data: [],
							borderColor: '#16a34a',
							backgroundColor: 'rgba(22, 163, 74, 0.1)',
							tension: 0.4,
							fill: true,
							borderWidth: 2,
						},
						{
							label: 'Balance',
							data: [],
							borderColor: '#3b82f6',
							backgroundColor: 'rgba(59, 130, 246, 0.1)',
							tension: 0.4,
							fill: true,
							borderWidth: 2,
						},
						{
							label: 'Open Risk',
							data: [],
							borderColor: '#dc2626',
							backgroundColor: 'rgba(220, 38, 38, 0.1)',
							tension: 0.4,
							fill: true,
							borderWidth: 2,
						},
					],
				},
				options: {
					responsive: true,
					maintainAspectRatio: true,
					aspectRatio: 3.5,
					interaction: {
						intersect: false,
						mode: 'index',
					},
					plugins: {
						tooltip: {
							callbacks: {
								label: function(context) {
									const point = sortedData[context.dataIndex];
									if (!point) return '';
									
									const labels = [];
									if (context.datasetIndex === 0) {
										labels.push(`Equity: $${point.equity.toFixed(2)}`);
									} else if (context.datasetIndex === 1) {
										labels.push(`Balance: $${point.balance.toFixed(2)}`);
									} else if (context.datasetIndex === 2) {
										labels.push(`Open Risk: $${point.openRisk.toFixed(2)}`);
									}
									
									if (context.datasetIndex === 0) {
										labels.push(`Realized P&L: $${point.realizedPnl.toFixed(2)}`);
									}
									
									return labels;
								},
							},
						},
						legend: {
							display: true,
							position: 'top',
						},
					},
					scales: {
						x: {
							type: 'linear',
							position: 'bottom',
							title: {
								display: true,
								text: 'Time',
							},
							ticks: {
								callback: function(value, index) {
									const point = sortedData[index];
									if (!point || index >= sortedData.length) return '';
									const date = new Date(point.timestamp);
									// Format based on time range
									if (currentTimeRange === '24h') {
										return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
									} else if (currentTimeRange === '72h') {
										return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + 
										       date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
									} else {
										return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
									}
								},
								maxRotation: 45,
								minRotation: 45,
							},
						},
						y: {
							beginAtZero: true, // Always start at zero (bottom)
							position: 'left',
							title: {
								display: true,
								text: 'Value ($)',
							},
							ticks: {
								callback: function(value) {
									return '$' + value.toFixed(0);
								},
							},
							// Dynamic scaling - zero at bottom, max at top
							min: 0, // Always start at zero
							max: function() {
								const allValues = sortedData.flatMap(d => [d.equity, d.balance, d.openRisk]);
								const maxValue = Math.max(...allValues, 1000); // At least show starting balance
								// Add 20% padding above max value, rounded to nearest 100
								const padded = maxValue * 1.2;
								return Math.ceil(padded / 100) * 100;
							}(),
						},
					},
				},
			});
		}

		// Update chart data with proper labels
		accountValueChart.data.labels = sortedData.map(d => {
			const date = new Date(d.timestamp);
			if (currentTimeRange === '24h' || currentTimeRange === '72h') {
				return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
			}
			return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
		});
		accountValueChart.data.datasets[0].data = sortedData.map(d => d.equity);
		accountValueChart.data.datasets[1].data = sortedData.map(d => d.balance);
		accountValueChart.data.datasets[2].data = sortedData.map(d => d.openRisk);
		
		// Update dataset colors to match legend
		accountValueChart.data.datasets[0].borderColor = '#16a34a';
		accountValueChart.data.datasets[0].backgroundColor = 'rgba(22, 163, 74, 0.1)';
		accountValueChart.data.datasets[1].borderColor = '#3b82f6';
		accountValueChart.data.datasets[1].backgroundColor = 'rgba(59, 130, 246, 0.1)';
		accountValueChart.data.datasets[2].borderColor = '#dc2626';
		accountValueChart.data.datasets[2].backgroundColor = 'rgba(220, 38, 38, 0.1)';
		
		// Update Y-axis scale dynamically - zero at bottom, max at top
		const allValues = sortedData.flatMap(d => [d.equity, d.balance, d.openRisk]);
		const maxValue = Math.max(...allValues, 1000);
		
		// Update Y-axis max dynamically (zero stays at bottom)
		const paddedMax = maxValue * 1.2;
		const roundedMax = Math.ceil(paddedMax / 100) * 100;
		accountValueChart.options.scales.y.max = roundedMax;
		accountValueChart.options.scales.y.min = 0; // Always zero at bottom
		
		accountValueChart.update('none');
		
		if (container) container.classList.remove('loading');
	} catch (error) {
		console.error('Failed to update chart:', error);
		// Don't show error banner for server errors - chart will show fallback data
		if (!error.message.includes('Server Error')) {
			showError('Chart Error', 'Failed to load chart data: ' + error.message);
		}
		// Chart will show fallback data from try-catch above
		if (container) container.classList.remove('loading');
	}
}

// Display trades
function displayTrades(trades, tableBodyId) {
	const tbody = document.getElementById(tableBodyId);
	if (!tbody) return;
	
	if (trades.length === 0) {
		tbody.innerHTML = '<tr><td colspan="7">No trades found</td></tr>';
		return;
	}

	tbody.innerHTML = trades.map(trade => {
		const date = new Date(trade.ts);
		const pnl = trade.realizedPnl || 0;
		const pnlClass = pnl >= 0 ? 'positive' : 'negative';
		const pnlText = pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`;
		const rationalePreview = trade.rationale.substring(0, 60) + (trade.rationale.length > 60 ? '...' : '');
		
		// Escape rationale for HTML
		const rationaleEscaped = trade.rationale.replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, '\\n');

		return `
			<tr>
				<td>${date.toLocaleString()}</td>
				<td>${trade.coin}</td>
				<td><span class="badge ${trade.side}">${trade.side.toUpperCase()}</span></td>
				<td>${trade.size.toFixed(4)}</td>
				<td>$${trade.fillPrice.toFixed(2)}</td>
				<td class="metric-value ${pnlClass}">${pnlText}</td>
				<td>
					<a href="#" onclick="showRationale('${rationaleEscaped}'); return false;" style="color: #1a1a1a; text-decoration: underline;">
						${rationalePreview}
					</a>
				</td>
			</tr>
		`;
	}).join('');
}

// Show rationale modal
function showRationale(rationale) {
	const modal = document.getElementById('rationaleModal');
	const content = document.getElementById('modalContent');
	
	if (modal && content) {
		// Unescape rationale
		const unescaped = rationale.replace(/\\'/g, "'").replace(/&quot;/g, '"').replace(/\\n/g, '\n');
		content.textContent = unescaped;
		modal.classList.add('active');
	}
}

// Close modal
function closeModal() {
	const modal = document.getElementById('rationaleModal');
	if (modal) {
		modal.classList.remove('active');
	}
}

// Update metric display
function updateMetricDisplay(id, value, isPositive = null) {
	const element = document.getElementById(id);
	if (!element) return;
	
	element.textContent = value;
	if (isPositive !== null) {
		element.classList.remove('positive', 'negative');
		if (isPositive !== undefined) {
		element.classList.add(isPositive ? 'positive' : 'negative');
		}
	}
}

// Get time range timestamp
function getTimeRangeTs() {
	const now = Date.now();
	switch (currentTimeRange) {
		case '24h':
			return now - 24 * 60 * 60 * 1000;
		case '72h':
			return now - 72 * 60 * 60 * 1000;
		case '7d':
			return now - 7 * 24 * 60 * 60 * 1000;
		default:
			return 0; // All time
	}
}

// Start auto-refresh
function startAutoRefresh() {
	setInterval(async () => {
		if (!convex) return;
		
		try {
			await Promise.all([
				loadMetrics(),
				loadRecentTrades(),
				loadPositions(),
				loadTopTrades(),
				updateChart(),
			]);
		} catch (error) {
			console.error('Auto-refresh error:', error);
		}
	}, 5000);
}

// Make functions available globally
window.showRationale = showRationale;
window.closeModal = closeModal;
window.refreshData = loadAllData;

// Initialize dashboard - wait for Convex library to load
window.initDashboard = function() {
	if (!window.convex || typeof window.convex.query !== 'function') {
		// Wait for Convex library
		waitForConvex(100, 50).then(() => {
			initDashboard();
		}).catch((error) => {
			console.error('Dashboard initialization failed:', error);
			showError('Initialization Error', error.message);
			updateStatus('Error', false);
		});
		return;
	}
	
	// Convex is loaded, proceed with initialization
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', () => {
			initDashboard();
		});
	} else {
		initDashboard();
	}
};

// Auto-initialize if Convex is already loaded
if (window.convex && typeof window.convex.query === 'function') {
	window.initDashboard();
} else if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', window.initDashboard);
} else {
	window.initDashboard();
}

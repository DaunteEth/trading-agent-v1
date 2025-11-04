import React, { Component, ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Props {
	children: ReactNode;
	fallback?: ReactNode;
}

interface State {
	hasError: boolean;
	error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
	constructor(props: Props) {
		super(props);
		this.state = { hasError: false, error: null };
	}

	static getDerivedStateFromError(error: Error): State {
		return { hasError: true, error };
	}

	componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		console.error('ErrorBoundary caught error:', error, errorInfo);
	}

	render() {
		if (this.state.hasError) {
			if (this.props.fallback) {
				return this.props.fallback;
			}

			return (
				<Card className="border-error">
					<CardHeader>
						<CardTitle className="text-error">Something went wrong</CardTitle>
					</CardHeader>
					<CardContent>
						<p className="text-sm text-muted-foreground mb-4">
							{this.state.error?.message || 'An unexpected error occurred'}
						</p>
						<Button
							onClick={() => {
								this.setState({ hasError: false, error: null });
								window.location.reload();
							}}
							variant="outline"
							size="sm"
						>
							Reload Page
						</Button>
					</CardContent>
				</Card>
			);
		}

		return this.props.children;
	}
}


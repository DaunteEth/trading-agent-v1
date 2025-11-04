import { useState, useRef, useEffect } from 'react';
import { useQuery, useAction } from 'convex/react';
import { api } from '@/lib/convex';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MessageRenderer } from './MessageRenderer';

interface ChatMessage {
	_id: string;
	ts: number;
	role: 'user' | 'assistant' | 'system';
	content: string;
	metadata?: {
		toolCalls?: string[];
		paramChanges?: string[];
		affectedCoins?: string[];
	};
}

export function ChatPanel() {
	const [input, setInput] = useState('');
	const [sessionId, setSessionId] = useState<string | null>(() => {
		// Restore session from localStorage
		if (typeof window !== 'undefined') {
			return localStorage.getItem('chatSessionId') || null;
		}
		return null;
	});
	const [isSending, setIsSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const messagesEndRef = useRef<HTMLDivElement>(null);

	const messages = useQuery(
		api.chat.getHistory.getHistory,
		sessionId ? { sessionId, limit: 50 } : { limit: 50 }
	) as ChatMessage[] | undefined;

	const sendMessage = useAction(api.chat.sendMessage.sendMessage);
	
	// Persist sessionId to localStorage
	useEffect(() => {
		if (sessionId && typeof window !== 'undefined') {
			localStorage.setItem('chatSessionId', sessionId);
		}
	}, [sessionId]);

	const scrollToBottom = () => {
		messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
	};

	useEffect(() => {
		scrollToBottom();
	}, [messages]);

	const handleSend = async () => {
		if (!input.trim() || isSending) return;

		const userMessage = input.trim();
		setInput('');
		setIsSending(true);

		try {
			setError(null);
			const result = await sendMessage({
				message: userMessage,
				sessionId: sessionId ?? undefined,
			});

			if (!sessionId) {
				setSessionId(result.sessionId);
			}
		} catch (err) {
			console.error('Failed to send message:', err);
			setError(err instanceof Error ? err.message : 'Failed to send message');
		} finally {
			setIsSending(false);
		}
	};

	const handleKeyPress = (e: React.KeyboardEvent) => {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

	return (
		<Card className="flex flex-col h-full max-h-[600px]">
			<CardHeader className="pb-2 border-b border-border">
				<div className="flex items-center justify-between">
					<CardTitle className="text-base font-medium">Strategy Assistant</CardTitle>
					{sessionId && (
						<button
							onClick={() => {
								setSessionId(null);
								if (typeof window !== 'undefined') {
									localStorage.removeItem('chatSessionId');
								}
							}}
							className="text-xs text-muted-foreground hover:text-foreground transition-colors"
						>
							New Chat
						</button>
					)}
				</div>
				<p className="text-xs text-muted-foreground mt-1">
					Ask about strategy, performance, or request parameter changes
				</p>
			</CardHeader>
			
			<CardContent className="flex-1 overflow-y-auto p-3 space-y-3 min-h-[300px]">
				{error && (
					<div className="bg-error/10 border border-error text-error px-3 py-2 rounded text-xs">
						{error}
					</div>
				)}
				{!messages || messages.length === 0 ? (
					<div className="h-full flex items-center justify-center">
						<div className="text-center text-muted-foreground text-sm">
							<p className="font-medium mb-2">Ask me anything about:</p>
							<ul className="text-xs space-y-1">
								<li>• Current strategy configuration</li>
								<li>• Why trades aren't executing</li>
								<li>• Performance analysis</li>
								<li>• Parameter adjustments</li>
							</ul>
						</div>
					</div>
				) : (
					<>
						{messages.map((msg) => (
							<div
								key={msg._id}
								className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
							>
								<div
									className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
										msg.role === 'user'
											? 'bg-primary text-primary-foreground ml-auto'
											: 'bg-muted text-foreground'
									}`}
								>
									<MessageRenderer content={msg.content} role={msg.role} />
									{msg.metadata?.toolCalls && msg.metadata.toolCalls.length > 0 && (
										<div className="mt-2 pt-2 border-t border-border/50 text-xs opacity-70">
											🔧 Tools: {msg.metadata.toolCalls.join(', ')}
										</div>
									)}
									{msg.metadata?.affectedCoins && msg.metadata.affectedCoins.length > 0 && (
										<div className="mt-1 text-xs opacity-70">
											✓ Modified: {msg.metadata.affectedCoins.join(', ')}
										</div>
									)}
								</div>
							</div>
						))}
						
						{/* Typing indicator when sending */}
						{isSending && (
							<div className="flex justify-start">
								<div className="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-muted text-foreground">
									<div className="flex items-center gap-1">
										<div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
										<div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
										<div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
									</div>
								</div>
							</div>
						)}
						
						<div ref={messagesEndRef} />
					</>
				)}
			</CardContent>

			<div className="border-t border-border p-3">
				<div className="flex gap-2">
					<textarea
						value={input}
						onChange={(e) => setInput(e.target.value)}
						onKeyPress={handleKeyPress}
						placeholder="Ask about strategy or request changes..."
						className="flex-1 min-h-[60px] max-h-[120px] px-3 py-2 text-sm bg-background border border-border rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-primary"
						disabled={isSending}
					/>
					<Button
						onClick={handleSend}
						disabled={!input.trim() || isSending}
						variant="primary"
						size="sm"
						className="self-end"
					>
						{isSending ? 'Sending...' : 'Send'}
					</Button>
				</div>
				<p className="text-xs text-muted-foreground mt-2">
					Press Enter to send, Shift+Enter for new line
				</p>
			</div>
		</Card>
	);
}


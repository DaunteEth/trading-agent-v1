import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MessageRendererProps {
	content: string;
	role: 'user' | 'assistant' | 'system';
}

export function MessageRenderer({ content, role }: MessageRendererProps) {
	// User messages don't need markdown rendering
	if (role === 'user') {
		return <div className="whitespace-pre-wrap">{content}</div>;
	}

	// Assistant and system messages support markdown
	// Note: react-markdown v10+ doesn't support className prop on ReactMarkdown itself
	return (
		<div className="prose prose-sm max-w-none dark:prose-invert">
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				components={{
					// Style headings
					h1: ({ children }) => (
						<h1 className="text-lg font-bold mt-4 mb-2 first:mt-0">{children}</h1>
					),
					h2: ({ children }) => (
						<h2 className="text-base font-bold mt-3 mb-2 first:mt-0">{children}</h2>
					),
					h3: ({ children }) => (
						<h3 className="text-sm font-semibold mt-2 mb-1 first:mt-0">{children}</h3>
					),
					// Style paragraphs
					p: ({ children }) => (
						<p className="mb-2 last:mb-0">{children}</p>
					),
					// Style lists
					ul: ({ children }) => (
						<ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>
					),
					ol: ({ children }) => (
						<ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>
					),
					li: ({ children }) => (
						<li className="text-sm">{children}</li>
					),
					// Style code blocks
					code: ({ inline, children, ...props }: any) => {
						if (inline) {
							return (
								<code
									className="px-1.5 py-0.5 rounded bg-muted text-xs font-mono"
									{...props}
								>
									{children}
								</code>
							);
						}
						return (
							<code
								className="block p-2 my-2 rounded bg-muted text-xs font-mono overflow-x-auto"
								{...props}
							>
								{children}
							</code>
						);
					},
					// Style tables
					table: ({ children }) => (
						<div className="overflow-x-auto my-2">
							<table className="min-w-full border-collapse border border-border text-xs">
								{children}
							</table>
						</div>
					),
					thead: ({ children }) => (
						<thead className="bg-muted">{children}</thead>
					),
					th: ({ children }) => (
						<th className="border border-border px-2 py-1 text-left font-semibold">
							{children}
						</th>
					),
					td: ({ children }) => (
						<td className="border border-border px-2 py-1">{children}</td>
					),
					// Style blockquotes
					blockquote: ({ children }) => (
						<blockquote className="border-l-4 border-primary pl-3 my-2 italic text-muted-foreground">
							{children}
						</blockquote>
					),
					// Style links
					a: ({ children, href }) => (
						<a
							href={href}
							target="_blank"
							rel="noopener noreferrer"
							className="text-primary hover:underline"
						>
							{children}
						</a>
					),
					// Style horizontal rules
					hr: () => <hr className="my-3 border-border" />,
					// Style strong/bold
					strong: ({ children }) => (
						<strong className="font-semibold">{children}</strong>
					),
					// Style emphasis/italic
					em: ({ children }) => (
						<em className="italic">{children}</em>
					),
				}}
			>
				{content}
			</ReactMarkdown>
		</div>
	);
}

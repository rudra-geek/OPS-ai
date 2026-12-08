import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  language: string;
  code: string;
}

function highlightCode(code: string) {
  // Lightweight monochrome-first syntax highlighter with subtle muted accents
  const tokenRegex =
    /(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|import|export|from|if|else|for|while|switch|case|break|async|await|try|catch|type|interface|class|extends|new|true|false|null|undefined)\b|\b(\d+(?:\.\d+)?)\b/gm;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      parts.push(code.slice(lastIndex, match.index));
    }

    const [full, comment, str, keyword, num] = match;
    if (comment) {
      parts.push(
        <span key={key++} className="text-neutral-500 italic">
          {full}
        </span>
      );
    } else if (str) {
      parts.push(
        <span key={key++} className="text-neutral-300">
          {full}
        </span>
      );
    } else if (keyword) {
      parts.push(
        <span key={key++} className="text-white font-semibold">
          {full}
        </span>
      );
    } else if (num) {
      parts.push(
        <span key={key++} className="text-neutral-200 underline decoration-neutral-700 underline-offset-2">
          {full}
        </span>
      );
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < code.length) {
    parts.push(code.slice(lastIndex));
  }

  return parts;
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="my-3 rounded-xl overflow-hidden border text-xs"
      style={{
        backgroundColor: 'var(--code-bg)',
        borderColor: 'var(--border-color)',
      }}
    >
      <div
        className="flex items-center justify-between px-3.5 py-2 border-b text-[11px]"
        style={{
          borderColor: 'var(--border-color)',
          color: 'var(--text-secondary)',
        }}
      >
        <span className="font-mono uppercase tracking-wider">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-md transition cursor-pointer hover:opacity-80"
          style={{ color: 'var(--text-primary)' }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto font-mono leading-relaxed text-[12px] m-0">
        <code>{highlightCode(code)}</code>
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="prose-opsai text-sm leading-relaxed break-words space-y-2.5">
      <ReactMarkdown
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');

            if (isBlock) {
              return <CodeBlock language={match?.[1] || 'text'} code={text} />;
            }

            return (
              <code
                className="px-1.5 py-0.5 rounded-md font-mono text-[12px] border"
                style={{
                  backgroundColor: 'var(--code-bg)',
                  borderColor: 'var(--border-color)',
                }}
                {...props}
              >
                {children}
              </code>
            );
          },
          blockquote({ children }) {
            return (
              <blockquote
                className="border-l-2 pl-3 my-2 italic"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                }}
              >
                {children}
              </blockquote>
            );
          },
          ul({ children }) {
            return <ul className="list-disc pl-5 space-y-1">{children}</ul>;
          },
          ol({ children }) {
            return <ol className="list-decimal pl-5 space-y-1">{children}</ol>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import * as path from 'path';

export class LearnPDDLPanel {
    private panel: vscode.WebviewPanel | undefined;
    private readonly context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    async show() {
        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.One);
        } else {
            this.panel = vscode.window.createWebviewPanel(
                'learnPddl',
                'PDDLsam: Learn PDDL',
                vscode.ViewColumn.One,
                { 
                    enableScripts: true, 
                    retainContextWhenHidden: true 
                }
            );
            this.panel.onDidDispose(() => { this.panel = undefined; });
        }

        const guidePath = path.join(this.context.extensionPath, 'STUDENT_GUIDE.md');
        let markdownContent = '';
        
        try {
            markdownContent = await fs.readFile(guidePath, 'utf8');
        } catch (error) {
            markdownContent = '# Error loading guide\n\nCould not load the student guide.';
        }

        this.panel.webview.html = this.render(markdownContent);
    }

    dispose() {
        if (this.panel) this.panel.dispose();
    }

    private render(markdownContent: string): string {
        // Convert markdown to HTML (basic conversion)
        const html = this.markdownToHtml(markdownContent);
        
        return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PDDLsam: Learn PDDL</title>
  <style>
    * { box-sizing: border-box; }
    body { 
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--vscode-editor-background);
      color: var(--vscode-editor-foreground);
      padding: 0;
      margin: 0;
      line-height: 1.6;
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
      padding: 40px 20px;
    }
    h1 {
      font-size: 42px;
      font-weight: 700;
      margin: 0 0 12px 0;
      color: var(--vscode-textLink-foreground);
      border-bottom: 3px solid var(--vscode-textLink-foreground);
      padding-bottom: 16px;
    }
    h2 {
      font-size: 28px;
      font-weight: 600;
      margin: 48px 0 16px 0;
      color: var(--vscode-textLink-foreground);
      border-bottom: 2px solid var(--vscode-panel-border);
      padding-bottom: 8px;
    }
    h3 {
      font-size: 20px;
      font-weight: 600;
      margin: 32px 0 12px 0;
      color: var(--vscode-textLink-activeForeground);
    }
    blockquote {
      margin: 16px 0;
      padding: 12px 16px;
      border-left: 4px solid var(--vscode-textLink-foreground);
      background: var(--vscode-textBlockQuote-background);
      color: var(--vscode-textBlockQuote-foreground);
      font-style: italic;
    }
    blockquote strong {
      font-weight: 600;
      color: var(--vscode-textLink-foreground);
    }
    p {
      margin: 12px 0;
      line-height: 1.7;
    }
    ul, ol {
      margin: 12px 0;
      padding-left: 24px;
    }
    li {
      margin: 8px 0;
      line-height: 1.6;
    }
    code {
      font-family: var(--vscode-editor-font-family, "SF Mono", Monaco, Menlo, monospace);
      font-size: 0.9em;
      background: var(--vscode-textCodeBlock-background);
      color: var(--vscode-textPreformat-foreground);
      padding: 2px 6px;
      border-radius: 3px;
    }
    pre {
      margin: 16px 0;
      padding: 16px;
      background: var(--vscode-textCodeBlock-background);
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      overflow-x: auto;
      font-size: 13px;
      line-height: 1.5;
    }
    pre code {
      padding: 0;
      background: transparent;
      font-size: inherit;
    }
    /* Editor-like code blocks with line numbers */
    pre.codeblock { counter-reset: line; tab-size: 2; }
    pre.codeblock code .code-line { display: block; white-space: pre; }
    pre.codeblock code .code-line::before {
      counter-increment: line;
      content: counter(line);
      display: inline-block;
      width: 2ch;
      margin-right: 12px;
      color: var(--vscode-editorLineNumber-foreground, #6e7681);
      text-align: right;
      opacity: 0.8;
    }
    /* PDDL Syntax Highlighting */
    .keyword { color: var(--vscode-symbolIcon-keywordForeground, #569cd6); font-weight: 600; }
    .pddl-section { color: var(--vscode-symbolIcon-methodForeground, #dcdcaa); font-weight: 600; }
    .string { color: var(--vscode-symbolIcon-stringForeground, #ce9178); }
    .variable { color: var(--vscode-symbolIcon-variableForeground, #9cdcfe); }
    .comment { color: var(--vscode-symbolIcon-textForeground, #6a9955); font-style: italic; }
    .operator { color: var(--vscode-symbolIcon-operatorForeground, #d4d4d4); }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 14px;
    }
    th, td {
      padding: 12px;
      text-align: left;
      border: 1px solid var(--vscode-panel-border);
    }
    th {
      font-weight: 600;
      background: var(--vscode-input-background);
      color: var(--vscode-editor-foreground);
    }
    tr:nth-child(even) {
      background: var(--vscode-list-hoverBackground);
    }
    hr {
      border: none;
      border-top: 2px solid var(--vscode-panel-border);
      margin: 48px 0;
    }
    strong {
      font-weight: 600;
      color: var(--vscode-textLink-activeForeground);
    }
    .emoji {
      font-size: 1.2em;
    }
    a {
      color: var(--vscode-textLink-foreground);
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="container">
    ${html}
  </div>
</body>
</html>`;
    }

    private markdownToHtml(markdown: string): string {
        let html = markdown;

        // Headers
        html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
        html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
        html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');

        // Horizontal rules
        html = html.replace(/^---$/gm, '<hr>');

        // Code blocks
        html = html.replace(/```(\w+)?\n([\s\S]*?)```/g, (match, lang, code) => {
            const raw = code.replace(/\s+$/,'');
            const trimmedCode = this.normalizeIndent(raw);
            const highlighted = (lang === 'pddl' || !lang) ? this.highlightPDDL(trimmedCode) : this.escapeHtml(trimmedCode);
            // Wrap each line for line numbers
            const withLines = highlighted
                .split('\n')
                .map(line => `<span class="code-line">${line || ' '}</span>`) // preserve empty lines
                .join('');
            return `<pre class="codeblock"><code>${withLines}</code></pre>`;
        });

        // Blockquotes
        html = html.replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>');

        // Tables
        html = this.convertTables(html);

        // Bold
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

        // Inline code
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

        // Lists (unordered)
        html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
        html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');

        // Lists (ordered)
        html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

        // Links
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

        // Paragraphs (wrap non-tagged text)
        const lines = html.split('\n');
        let result = [];
        let inParagraph = false;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            
            if (!line) {
                if (inParagraph) {
                    result.push('</p>');
                    inParagraph = false;
                }
                continue;
            }

            const isTag = line.startsWith('<');
            
            if (!isTag) {
                if (!inParagraph) {
                    result.push('<p>');
                    inParagraph = true;
                }
                result.push(line);
            } else {
                if (inParagraph) {
                    result.push('</p>');
                    inParagraph = false;
                }
                result.push(line);
            }
        }

        if (inParagraph) {
            result.push('</p>');
        }

        return result.join('\n');
    }

    private convertTables(html: string): string {
        const tableRegex = /(\|.+\|\n)+/g;
        return html.replace(tableRegex, (match) => {
            const rows = match.trim().split('\n');
            if (rows.length < 2) return match;

            const headerRow = rows[0];
            const separatorRow = rows[1];
            const bodyRows = rows.slice(2);

            const headers = headerRow.split('|').map(h => h.trim()).filter(h => h);
            const body = bodyRows.map(row => 
                row.split('|').map(c => c.trim()).filter(c => c)
            );

            let tableHtml = '<table>\n<tr>';
            headers.forEach(h => {
                tableHtml += `<th>${h}</th>`;
            });
            tableHtml += '</tr>\n';

            body.forEach(row => {
                tableHtml += '<tr>';
                row.forEach(cell => {
                    tableHtml += `<td>${cell}</td>`;
                });
                tableHtml += '</tr>\n';
            });

            tableHtml += '</table>';
            return tableHtml;
        });
    }

    private escapeHtml(text: string): string {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    private highlightPDDL(code: string): string {
        let highlighted = this.escapeHtml(code);
        
        // PDDL Keywords
        const keywords = ['define', 'domain', 'problem', 'and', 'or', 'not', 'when', 'forall', 'exists', 'either'];
        keywords.forEach(kw => {
            highlighted = highlighted.replace(
                new RegExp(`\\b(${kw})\\b`, 'gi'),
                '<span class="keyword">$1</span>'
            );
        });

        // PDDL Sections
        const sections = [':requirements', ':types', ':predicates', ':action', ':parameters', 
                         ':precondition', ':effect', ':objects', ':init', ':goal', ':domain', 
                         ':strips', ':typing', ':negative-preconditions', ':disjunctive-preconditions',
                         ':equality', ':existential-preconditions', ':universal-preconditions',
                         ':quantified-preconditions', ':conditional-effects', ':adl'];
        sections.forEach(section => {
            highlighted = highlighted.replace(
                new RegExp(`(${section.replace(':', '\\:')})`, 'gi'),
                '<span class="pddl-section">$1</span>'
            );
        });

        // Variables (starting with ?)
        highlighted = highlighted.replace(/(\?[a-zA-Z0-9_-]+)/g, '<span class="variable">$1</span>');

        // Comments (starting with ;)
        highlighted = highlighted.replace(/(;[^\n]*)/g, '<span class="comment">$1</span>');

        // Operators and parentheses
        highlighted = highlighted.replace(/([()])/g, '<span class="operator">$1</span>');

        return highlighted;
    }

    // Normalize indentation by removing common leading spaces across all non-empty lines
    private normalizeIndent(code: string): string {
        const lines = code.split('\n');
        let minIndent: number | null = null;
        for (const line of lines) {
            if (!line.trim()) continue;
            const match = line.match(/^\s*/);
            const indent = match ? match[0].length : 0;
            if (minIndent === null || indent < minIndent) minIndent = indent;
        }
        if (!minIndent) return code;
        return lines.map(l => l.slice(Math.min(l.length, minIndent!))).join('\n');
    }
}


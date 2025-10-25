import * as vscode from 'vscode';
import * as fs from 'fs/promises';

/**
 * PDDL Diagnostics Provider
 * Provides warnings for unused predicates and other common issues
 */

interface Predicate {
    name: string;
    line: number;
    character: number;
    length: number;
}

interface PredicateUsage {
    predicate: Predicate;
    used: boolean;
}

/**
 * Extract predicate definitions from domain file
 */
function extractPredicates(content: string): Predicate[] {
    const predicates: Predicate[] = [];
    const lines = content.split('\n');
    
    let inPredicatesSection = false;
    let parenDepth = 0;
    
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];
        
        // Check if we're entering the predicates section
        if (line.includes(':predicates')) {
            inPredicatesSection = true;
            parenDepth = 0;
            // Count parentheses on this line
            for (const char of line) {
                if (char === '(') parenDepth++;
                if (char === ')') parenDepth--;
            }
            continue;
        }
        
        if (inPredicatesSection) {
            // Extract predicates
            const predicateMatch = line.match(/\(\s*([a-zA-Z][a-zA-Z0-9\-_]*)/);
            if (predicateMatch && predicateMatch[1]) {
                const predicateName = predicateMatch[1];
                const charIndex = line.indexOf(predicateName);
                
                predicates.push({
                    name: predicateName,
                    line: lineIndex,
                    character: charIndex,
                    length: predicateName.length
                });
            }
            
            // Count parentheses to know when predicates section ends
            for (const char of line) {
                if (char === '(') parenDepth++;
                if (char === ')') parenDepth--;
            }
            
            // If we've closed all parentheses, we're done with predicates section
            if (parenDepth <= 0) {
                inPredicatesSection = false;
            }
        }
    }
    
    return predicates;
}

/**
 * Check if a predicate is used in the content
 */
function isPredicateUsed(predicateName: string, content: string): boolean {
    // Create a regex that matches the predicate name as a complete word
    // This should match (predicate-name ...) but not as part of another word
    const regex = new RegExp(`\\(\\s*${escapeRegex(predicateName)}(?:\\s|\\))`, 'g');
    
    // Split content into sections
    const lines = content.split('\n');
    let inPredicatesSection = false;
    let parenDepth = 0;
    
    for (const line of lines) {
        // Skip the predicates definition section
        if (line.includes(':predicates')) {
            inPredicatesSection = true;
            parenDepth = 0;
            for (const char of line) {
                if (char === '(') parenDepth++;
                if (char === ')') parenDepth--;
            }
            continue;
        }
        
        if (inPredicatesSection) {
            for (const char of line) {
                if (char === '(') parenDepth++;
                if (char === ')') parenDepth--;
            }
            if (parenDepth <= 0) {
                inPredicatesSection = false;
            }
            continue;
        }
        
        // Check for usage in this line (outside predicates section)
        if (regex.test(line)) {
            return true;
        }
    }
    
    return false;
}

/**
 * Escape special regex characters
 */
function escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Get the corresponding problem file for a domain
 */
async function findProblemFile(domainUri: vscode.Uri): Promise<vscode.Uri | null> {
    const domainDir = vscode.Uri.joinPath(domainUri, '..');
    
    try {
        const files = await vscode.workspace.fs.readDirectory(domainDir);
        
        // Look for problem files in the same directory
        for (const [filename, fileType] of files) {
            if (fileType === vscode.FileType.File && 
                filename.endsWith('.pddl') && 
                filename !== domainUri.path.split('/').pop()) {
                
                const fileUri = vscode.Uri.joinPath(domainDir, filename);
                const content = await vscode.workspace.fs.readFile(fileUri);
                const contentStr = Buffer.from(content).toString('utf8');
                
                // Check if it's a problem file
                if (contentStr.includes('(define (problem') || contentStr.includes('(define(problem')) {
                    return fileUri;
                }
            }
        }
    } catch (error) {
        // Directory read failed, return null
    }
    
    return null;
}

/**
 * Analyze domain file for unused predicates
 */
export async function analyzeDomainFile(document: vscode.TextDocument): Promise<vscode.Diagnostic[]> {
    const diagnostics: vscode.Diagnostic[] = [];
    const content = document.getText();
    
    // Only analyze domain files
    if (!content.includes('(define (domain') && !content.includes('(define(domain')) {
        return diagnostics;
    }
    
    // Extract predicates
    const predicates = extractPredicates(content);
    
    if (predicates.length === 0) {
        return diagnostics;
    }
    
    // Check usage in domain file
    const predicateUsage = new Map<string, boolean>();
    for (const predicate of predicates) {
        predicateUsage.set(predicate.name, isPredicateUsed(predicate.name, content));
    }
    
    // Also check usage in problem file if it exists
    try {
        const problemUri = await findProblemFile(document.uri);
        if (problemUri) {
            const problemContent = await vscode.workspace.fs.readFile(problemUri);
            const problemStr = Buffer.from(problemContent).toString('utf8');
            
            // Update usage based on problem file
            for (const predicate of predicates) {
                if (isPredicateUsed(predicate.name, problemStr)) {
                    predicateUsage.set(predicate.name, true);
                }
            }
        }
    } catch (error) {
        // Couldn't read problem file, that's okay
    }
    
    // Create diagnostics for unused predicates
    for (const predicate of predicates) {
        if (!predicateUsage.get(predicate.name)) {
            const range = new vscode.Range(
                predicate.line,
                predicate.character,
                predicate.line,
                predicate.character + predicate.length
            );
            
            const diagnostic = new vscode.Diagnostic(
                range,
                `Predicate '${predicate.name}' is defined but never used in actions, initial state, or goal`,
                vscode.DiagnosticSeverity.Warning
            );
            
            diagnostic.code = 'unused-predicate';
            diagnostic.source = 'PDDLsam';
            
            // Add helpful message
            diagnostic.relatedInformation = [
                new vscode.DiagnosticRelatedInformation(
                    new vscode.Location(document.uri, range),
                    '💡 PDDLsam Tip: Remove unused predicates or use them in your actions, :init, or :goal'
                )
            ];
            
            diagnostics.push(diagnostic);
        }
    }
    
    return diagnostics;
}

/**
 * Create and register the diagnostic collection
 */
export function createDiagnosticCollection(context: vscode.ExtensionContext): vscode.DiagnosticCollection {
    const diagnosticCollection = vscode.languages.createDiagnosticCollection('pddl');
    context.subscriptions.push(diagnosticCollection);
    
    // Analyze on document open/change
    const analyzeDocument = async (document: vscode.TextDocument) => {
        if (document.languageId === 'pddl' || document.fileName.endsWith('.pddl')) {
            const diagnostics = await analyzeDomainFile(document);
            diagnosticCollection.set(document.uri, diagnostics);
        }
    };
    
    // Analyze all open documents
    vscode.workspace.textDocuments.forEach(analyzeDocument);
    
    // Analyze on document open
    context.subscriptions.push(
        vscode.workspace.onDidOpenTextDocument(analyzeDocument)
    );
    
    // Analyze on document change (with debouncing)
    let timeout: NodeJS.Timeout | undefined;
    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(event => {
            if (timeout) {
                clearTimeout(timeout);
            }
            timeout = setTimeout(() => {
                analyzeDocument(event.document);
            }, 500); // Debounce for 500ms
        })
    );
    
    // Clear diagnostics on document close
    context.subscriptions.push(
        vscode.workspace.onDidCloseTextDocument(document => {
            diagnosticCollection.delete(document.uri);
        })
    );
    
    // Re-analyze on save (to check against updated problem files)
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (document) => {
            if (document.languageId === 'pddl' || document.fileName.endsWith('.pddl')) {
                // Re-analyze all PDDL files in case this was a problem file save
                for (const doc of vscode.workspace.textDocuments) {
                    if (doc.languageId === 'pddl' || doc.fileName.endsWith('.pddl')) {
                        await analyzeDocument(doc);
                    }
                }
            }
        })
    );
    
    return diagnosticCollection;
}


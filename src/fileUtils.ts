import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface PddlFiles {
    domain: string;
    problem: string;
}

/**
 * Detect if a file is a PDDL domain file
 */
async function isDomainFile(filePath: string): Promise<boolean> {
    try {
        const content = await fs.readFile(filePath, 'utf8');
        return content.includes('(define') && content.includes('(domain');
    } catch {
        return false;
    }
}

/**
 * Detect if a file is a PDDL problem file
 */
async function isProblemFile(filePath: string): Promise<boolean> {
    try {
        const content = await fs.readFile(filePath, 'utf8');
        return content.includes('(define') && content.includes('(problem');
    } catch {
        return false;
    }
}

/**
 * Find all PDDL files in a directory
 */
async function findPddlFilesInDirectory(dirPath: string): Promise<string[]> {
    try {
        const files = await fs.readdir(dirPath);
        const pddlFiles = files.filter(file => file.endsWith('.pddl'));
        return pddlFiles.map(file => path.join(dirPath, file));
    } catch {
        return [];
    }
}

/**
 * Auto-detect domain and problem files in the current workspace
 */
export async function detectPddlFiles(currentFilePath?: string): Promise<PddlFiles | null> {
    let searchDir: string;

    // If a file is open, search its directory
    if (currentFilePath) {
        searchDir = path.dirname(currentFilePath);
    } else {
        // Otherwise, use workspace root
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            return null;
        }
        searchDir = workspaceFolders[0].uri.fsPath;
    }

    // Find all PDDL files in the directory
    const pddlFiles = await findPddlFilesInDirectory(searchDir);
    
    if (pddlFiles.length === 0) {
        return null;
    }

    // Separate domain and problem files
    const domainFiles: string[] = [];
    const problemFiles: string[] = [];

    for (const file of pddlFiles) {
        if (await isDomainFile(file)) {
            domainFiles.push(file);
        } else if (await isProblemFile(file)) {
            problemFiles.push(file);
        }
    }

    // If we have exactly one domain and one problem, use them
    if (domainFiles.length === 1 && problemFiles.length === 1) {
        return {
            domain: domainFiles[0],
            problem: problemFiles[0]
        };
    }

    // If multiple files, prompt user to select
    let selectedDomain: string | undefined;
    let selectedProblem: string | undefined;

    if (domainFiles.length > 1) {
        const domainOptions = domainFiles.map(f => ({
            label: path.basename(f),
            description: path.dirname(f),
            filePath: f
        }));

        const selected = await vscode.window.showQuickPick(domainOptions, {
            placeHolder: 'Select a domain file'
        });

        if (!selected) {
            return null;
        }
        selectedDomain = selected.filePath;
    } else if (domainFiles.length === 1) {
        selectedDomain = domainFiles[0];
    }

    if (problemFiles.length > 1) {
        const problemOptions = problemFiles.map(f => ({
            label: path.basename(f),
            description: path.dirname(f),
            filePath: f
        }));

        const selected = await vscode.window.showQuickPick(problemOptions, {
            placeHolder: 'Select a problem file'
        });

        if (!selected) {
            return null;
        }
        selectedProblem = selected.filePath;
    } else if (problemFiles.length === 1) {
        selectedProblem = problemFiles[0];
    }

    // Ensure we have both files
    if (!selectedDomain || !selectedProblem) {
        return null;
    }

    return {
        domain: selectedDomain,
        problem: selectedProblem
    };
}

/**
 * Get the problem name from a problem file path
 */
export function getProblemName(problemFilePath: string): string {
    const basename = path.basename(problemFilePath, '.pddl');
    return basename;
}


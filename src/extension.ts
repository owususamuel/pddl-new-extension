import * as vscode from 'vscode';
import { detectPddlFiles, getProblemName } from './fileUtils';
import { runPlanner, PlannerResult } from './plannerService';
import { createDiagnosticCollection } from './diagnostics';
import { PDDLInsightsPanel } from './insights';
import { LearnPDDLPanel } from './learnPddl';
import * as path from 'path';

let outputChannel: vscode.OutputChannel;
let insightsPanel: PDDLInsightsPanel;
let learnPanel: LearnPDDLPanel;

/**
 * Called when the extension is activated
 */
export function activate(context: vscode.ExtensionContext) {
    console.log('PDDLsam extension is now active');

    // Create output channel
    outputChannel = vscode.window.createOutputChannel('PDDLsam Planner');
    context.subscriptions.push(outputChannel);

    // Create insights panel
    insightsPanel = new PDDLInsightsPanel(context);

    // Create learn panel
    learnPanel = new LearnPDDLPanel(context);

    // Register the "Run Planner" command
    const runPlannerCommand = vscode.commands.registerCommand('pddl.runPlanner', async () => {
        await executePlanner(context);
    });

    // Register the "Visualize PDDL" command
    const visualizeCommand = vscode.commands.registerCommand('pddl.visualize', async () => {
        await visualizePDDL(context);
    });

    // Register the "Learn PDDL" command
    const learnCommand = vscode.commands.registerCommand('pddl.learnPddl', async () => {
        await learnPanel.show();
    });

    context.subscriptions.push(runPlannerCommand);
    context.subscriptions.push(visualizeCommand);
    context.subscriptions.push(learnCommand);

    // Enable diagnostics for unused predicates
    createDiagnosticCollection(context);
}

/**
 * Execute the planner
 */
async function executePlanner(context: vscode.ExtensionContext) {
    outputChannel.show();
    outputChannel.clear();

    // Get current file path
    const editor = vscode.window.activeTextEditor;
    const currentFilePath = editor?.document.uri.fsPath;

    // We'll capture results inside progress and handle UI after to ensure the progress closes promptly
    let pddlFiles: { domain: string; problem: string } | null = null;
    let plannerResult: PlannerResult | null = null;

    // Show progress notification (auto-closes when the inner promise resolves)
    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'Running PDDLsam Planner...',
            cancellable: false
        },
        async (progress) => {
            try {
                // Detect domain and problem files
                progress.report({ message: 'Detecting PDDL files...' });
                pddlFiles = await detectPddlFiles(currentFilePath);

                if (!pddlFiles) {
                    vscode.window.showErrorMessage(
                        'Could not find domain and problem PDDL files. Please ensure both files are in the same directory.'
                    );
                    outputChannel.appendLine('ERROR: Could not detect domain and problem files');
                    return;
                }

                outputChannel.appendLine(`Detected domain: ${pddlFiles.domain}`);
                outputChannel.appendLine(`Detected problem: ${pddlFiles.problem}`);
                outputChannel.appendLine('');

                // Run the planner
                progress.report({ message: 'Running Fast Downward planner...' });
                const result = await runPlanner(
                    context.extensionPath,
                    pddlFiles.domain,
                    pddlFiles.problem,
                    outputChannel
                );
                plannerResult = result;
            } catch (error: any) {
                const errorMsg = error.message || 'An unexpected error occurred';
                vscode.window.showErrorMessage(`✗ Error: ${errorMsg}`);
                outputChannel.appendLine(`ERROR: ${errorMsg}`);
                if (error.stack) {
                    outputChannel.appendLine(error.stack);
                }
            }
        }
    );

    // After progress closes, handle UI: auto-visualize and toast
    if (!pddlFiles || !plannerResult) {
        return;
    }
    
    // Type assertions to help TypeScript understand these are defined
    const files: { domain: string; problem: string } = pddlFiles;
    const result: PlannerResult = plannerResult;
    
    if (result.success && result.planFilePath) {
        const problemName = getProblemName(files.problem);
        const actionsCount = result.planContent?.split('\n').filter((line: string) => 
            line.trim() && !line.trim().startsWith(';')
        ).length || 0;
        const timeStr = result.executionTime 
            ? ` in ${(result.executionTime / 1000).toFixed(2)}s`
            : '';

        // Auto-open insights
        await insightsPanel.show(
            files.domain,
            files.problem,
            result.planFilePath
        );

        // Offer to open the plan file
        const action = await vscode.window.showInformationMessage(
            `✓ Plan found with ${actionsCount} actions${timeStr}. Saved to solution.plan`,
            'Open Plan File'
        );
        if (action === 'Open Plan File') {
            const planUri = vscode.Uri.file(result.planFilePath);
            const doc = await vscode.workspace.openTextDocument(planUri);
            await vscode.window.showTextDocument(doc, {
                preview: false,
                viewColumn: vscode.ViewColumn.Beside
            });
        }
    } else {
        const errorMsg = result.errorMessage || 'Failed to generate plan';
        vscode.window.showErrorMessage(`✗ ${errorMsg}`);
    }
}

/**
 * Visualize PDDL domain and problem
 */
async function visualizePDDL(context: vscode.ExtensionContext) {
    try {
        // Get current file path
        const editor = vscode.window.activeTextEditor;
        const currentFilePath = editor?.document.uri.fsPath;

        // Detect domain and problem files
        const pddlFiles = await detectPddlFiles(currentFilePath);

        if (!pddlFiles) {
            vscode.window.showErrorMessage(
                'Could not find domain and problem PDDL files. Please ensure both files are in the same directory.'
            );
            return;
        }

        // Prefer solution.plan; fall back to legacy <problem>.plan if present
        const problemDir = path.dirname(pddlFiles.problem);
        const legacyPlan = path.join(problemDir, `${path.basename(pddlFiles.problem, '.pddl')}.plan`);
        const solutionPlan = path.join(problemDir, 'solution.plan');

        let planFilePath = solutionPlan;
        try {
            await (await import('fs/promises')).access(solutionPlan);
        } catch {
            planFilePath = legacyPlan;
        }

        // Show insights
        await insightsPanel.show(
            pddlFiles.domain,
            pddlFiles.problem,
            planFilePath
        );

    } catch (error: any) {
        vscode.window.showErrorMessage(`Error visualizing PDDL: ${error.message}`);
    }
}

/**
 * Called when the extension is deactivated
 */
export function deactivate() {
    if (outputChannel) {
        outputChannel.dispose();
    }
    if (insightsPanel) {
        insightsPanel.dispose();
    }
    if (learnPanel) {
        learnPanel.dispose();
    }
}


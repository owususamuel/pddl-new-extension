import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface PlannerResult {
    success: boolean;
    planContent?: string;
    planFilePath?: string;
    errorMessage?: string;
    executionTime?: number;
}

/**
 * Check if Python 3 is available on the system
 */
async function checkPythonAvailable(): Promise<{ available: boolean; command: string; version?: string }> {
    // On Windows, try 'python' first, then 'py'
    if (process.platform === 'win32') {
        // Try python command (most common on Windows)
        try {
            const { stdout } = await execAsync('python --version');
            const version = stdout.trim();
            // Check if it's Python 3.x
            if (version.includes('Python 3.')) {
                return { available: true, command: 'python', version };
            }
        } catch {
            // Try 'py' launcher (Windows Python launcher)
            try {
                const { stdout } = await execAsync('py --version');
                const version = stdout.trim();
                if (version.includes('Python 3.')) {
                    return { available: true, command: 'py', version };
                }
            } catch {
                // Python not found
            }
        }
    } else {
        // On macOS/Linux, try python3 first
        try {
            const { stdout } = await execAsync('python3 --version');
            return { available: true, command: 'python3', version: stdout.trim() };
        } catch {
            // Try python command as fallback
            try {
                const { stdout } = await execAsync('python --version');
                const version = stdout.trim();
                // Check if it's Python 3.x
                if (version.includes('Python 3.')) {
                    return { available: true, command: 'python', version };
                }
            } catch {
                // Python not found
            }
        }
    }
    return { available: false, command: '' };
}

/**
 * Get the path to the Fast Downward binary based on the OS
 */
function getFastDownwardPath(extensionPath: string): string {
    const platform = process.platform;
    
    if (platform === 'win32') {
        return path.join(extensionPath, 'planners', 'win32', 'fast-downward.py');
    } else if (platform === 'darwin') {
        return path.join(extensionPath, 'planners', 'darwin', 'fast-downward.py');
    } else {
        // Linux or other Unix-like systems (treat as darwin for now)
        return path.join(extensionPath, 'planners', 'darwin', 'fast-downward.py');
    }
}

/**
 * Check if Pyperplan is available as an alternative planner
 */
async function checkPyperplanAvailable(): Promise<{ available: boolean; command: string }> {
    // First check what Python command is available
    const pythonCheck = await checkPythonAvailable();
    if (!pythonCheck.available) {
        return { available: false, command: '' };
    }
    
    try {
        // Try pyperplan command directly
        await execAsync('pyperplan --help');
        return { available: true, command: 'pyperplan' };
    } catch {
        // Try python -m pyperplan with the detected Python command
        try {
            await execAsync(`${pythonCheck.command} -m pyperplan --help`);
            return { available: true, command: `${pythonCheck.command} -m pyperplan` };
        } catch {
            // On Windows, also try 'py' if we're using 'python'
            if (process.platform === 'win32' && pythonCheck.command === 'python') {
                try {
                    await execAsync('py -m pyperplan --help');
                    return { available: true, command: 'py -m pyperplan' };
                } catch {
                    // py also failed
                }
            }
            return { available: false, command: '' };
        }
    }
}

/**
 * Automatically install Pyperplan for Windows users
 */
async function installPyperplanAutomatically(pythonCommand: string, outputChannel: vscode.OutputChannel): Promise<boolean> {
    outputChannel.appendLine('🔧 Pyperplan not found. Attempting automatic installation...');
    
    // Try multiple installation methods
    const installationMethods = [
        `${pythonCommand} -m pip install pyperplan`,
        `${pythonCommand} -m pip install --user pyperplan`,
    ];
    
    // On Windows, also try 'py' if we're using 'python'
    if (process.platform === 'win32' && pythonCommand === 'python') {
        installationMethods.push('py -m pip install pyperplan');
        installationMethods.push('py -m pip install --user pyperplan');
    }
    
    for (const method of installationMethods) {
        try {
            outputChannel.appendLine(`Trying: ${method}`);
            
            const { stdout, stderr } = await execAsync(method, {
                timeout: 60000 // 1 minute timeout
            });
            
            if (stdout.includes('Successfully installed') || stdout.includes('Requirement already satisfied')) {
                outputChannel.appendLine('✅ Pyperplan installed successfully!');
                return true;
            } else {
                outputChannel.appendLine(`⚠️ Installation output: ${stdout}`);
                if (stderr) outputChannel.appendLine(`⚠️ Installation warnings: ${stderr}`);
                // Even if there are warnings, try to verify it works
                const check = await checkPyperplanAvailable();
                if (check.available) {
                    return true;
                }
            }
        } catch (error: any) {
            outputChannel.appendLine(`❌ Method failed: ${method} - ${error.message}`);
            continue; // Try next method
        }
    }
    
    outputChannel.appendLine('❌ All installation methods failed');
    return false;
}

/**
 * Ensure the planner has executable permissions (macOS/Linux)
 */
async function ensureExecutablePermissions(extensionPath: string): Promise<void> {
    if (process.platform !== 'win32') {
        const plannerDir = path.join(extensionPath, 'planners', 'darwin');
        try {
            // Set executable permissions on all files in the planner directory
            const files = await fs.readdir(plannerDir);
            for (const file of files) {
                const filePath = path.join(plannerDir, file);
                const stats = await fs.stat(filePath);
                if (stats.isFile()) {
                    await fs.chmod(filePath, 0o755);
                }
            }
        } catch (error) {
            console.error('Error setting executable permissions:', error);
        }
    }
}

/**
 * Extract domain and problem names from PDDL files
 */
async function extractNames(domainPath: string, problemPath: string): Promise<{ domain: string; problem: string }> {
    try {
        const domainContent = await fs.readFile(domainPath, 'utf8');
        const problemContent = await fs.readFile(problemPath, 'utf8');
        
        // Extract domain name - look for (define (domain NAME)
        const domainMatch = domainContent.match(/\(define\s+\(domain\s+([^\)]+)\)/i);
        const domainName = domainMatch ? domainMatch[1].trim() : 'unknown-domain';
        
        // Extract problem name - look for (define (problem NAME)
        const problemMatch = problemContent.match(/\(define\s+\(problem\s+([^\)]+)\)/i);
        const problemName = problemMatch ? problemMatch[1].trim() : 'unknown-problem';
        
        return { domain: domainName, problem: problemName };
    } catch {
        return { domain: 'unknown-domain', problem: 'unknown-problem' };
    }
}

/**
 * Format plan with timestamps and header/footer
 */
function formatPlanWithTimestamps(planContent: string, domainPath: string, problemPath: string): string {
    const lines = planContent.split('\n');
    const actionLines: string[] = [];
    
    // Extract actions (lines that don't start with ';' and aren't empty)
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith(';')) {
            actionLines.push(trimmed);
        }
    }
    
    // Calculate makespan (0.001 per action)
    const makespan = (actionLines.length * 0.001).toFixed(5);
    
    // Build formatted output
    const output: string[] = [];
    
    // Add header with domain and problem names (will be filled in asynchronously)
    output.push(';;!domain: ' + path.basename(domainPath, '.pddl'));
    output.push(';;!problem: ' + path.basename(problemPath, '.pddl'));
    output.push('');
    
    // Add timestamped actions
    actionLines.forEach((action, index) => {
        const timestamp = (index * 0.001).toFixed(5);
        output.push(`${timestamp}: ${action}`);
    });
    
    // Add footer
    output.push('');
    output.push(`; Makespan: ${makespan}`);
    output.push(`; Metric: ${makespan}`);
    output.push('');
    
    return output.join('\n');
}

/**
 * Extract specific details from planner output
 */
function extractPlannerDetails(stderr: string, stdout: string): {
    searchStats?: { expanded: number; evaluated: number; generated: number };
    translatorErrors?: string[];
    unsolvableReason?: string;
    specificErrors?: string[];
    translatorOperators?: number;
} {
    const details: any = {};
    const combinedOutput = stderr + '\n' + stdout;
    
    // Extract search statistics
    const expandedMatch = combinedOutput.match(/Expanded (\d+) state\(s\)/i);
    const evaluatedMatch = combinedOutput.match(/Evaluated (\d+) state\(s\)/i);
    const generatedMatch = combinedOutput.match(/Generated (\d+) state\(s\)/i);
    
    if (expandedMatch || evaluatedMatch || generatedMatch) {
        details.searchStats = {
            expanded: expandedMatch ? parseInt(expandedMatch[1]) : 0,
            evaluated: evaluatedMatch ? parseInt(evaluatedMatch[1]) : 0,
            generated: generatedMatch ? parseInt(generatedMatch[1]) : 0
        };
    }
    
    // Extract translator operator count (0 means no usable actions)
    const operatorsMatch = combinedOutput.match(/Translator operators:\s*(\d+)/i);
    if (operatorsMatch) {
        details.translatorOperators = parseInt(operatorsMatch[1]);
    }
    
    // Extract translator errors (more specific than generic errors)
    const translatorErrors: string[] = [];
    const errorLines = combinedOutput.split('\n').filter(line => 
        line.toLowerCase().includes('error:') || 
        line.toLowerCase().includes('warning:') ||
        line.toLowerCase().includes('undefined')
    );
    
    errorLines.forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !translatorErrors.includes(trimmed)) {
            translatorErrors.push(trimmed);
        }
    });
    
    if (translatorErrors.length > 0) {
        details.translatorErrors = translatorErrors.slice(0, 5); // Limit to 5 most relevant
    }
    
    // Detect specific unsolvability reasons
    if (combinedOutput.toLowerCase().includes('initial state is a dead end')) {
        details.unsolvableReason = 'initial_dead_end';
    } else if (combinedOutput.toLowerCase().includes('search space exhausted')) {
        details.unsolvableReason = 'exhausted_search';
    } else if (combinedOutput.toLowerCase().includes('completely explored state space')) {
        details.unsolvableReason = 'complete_exploration';
    } else if (combinedOutput.toLowerCase().includes('no successor')) {
        details.unsolvableReason = 'no_successors';
    }
    
    // Extract specific error types
    const specificErrors: string[] = [];
    if (combinedOutput.toLowerCase().includes('atom used in problem file is not defined in domain')) {
        specificErrors.push('undefined_predicate');
    }
    if (combinedOutput.toLowerCase().includes('object') && combinedOutput.toLowerCase().includes('not declared')) {
        specificErrors.push('undeclared_object');
    }
    if (combinedOutput.toLowerCase().includes('type mismatch')) {
        specificErrors.push('type_mismatch');
    }
    if (combinedOutput.toLowerCase().includes('action') && combinedOutput.toLowerCase().includes('empty')) {
        specificErrors.push('empty_action');
    }
    if (combinedOutput.toLowerCase().includes('goal can never be satisfied')) {
        specificErrors.push('impossible_goal');
    }
    
    if (specificErrors.length > 0) {
        details.specificErrors = specificErrors;
    }
    
    return details;
}

/**
 * Parse planner error output and provide helpful suggestions for students
 */
function parseErrorAndSuggest(stderr: string, stdout: string): string {
    const combinedOutput = (stderr + '\n' + stdout).toLowerCase();
    const details = extractPlannerDetails(stderr, stdout);
    
    // Check for common PDDL errors and provide helpful feedback
    
    // Empty or incomplete action definitions
    if (combinedOutput.includes('error') || combinedOutput.includes('parsing') || combinedOutput.includes('syntax')) {
        if (combinedOutput.includes('action') || combinedOutput.includes('parameters')) {
            return `PDDLsam Syntax Error: There appears to be an issue with your action definitions.

📚 Common issues:
   • Actions have empty parameters, preconditions, or effects
   • Missing or mismatched parentheses
   • Incorrect typing syntax (use "?var - type")
   
💡 Tip: Make sure each action has:
   - :parameters (?param1 - type1 ?param2 - type2)
   - :precondition (and ... conditions ...)
   - :effect (and ... effects ...)

Check the output above for specific line numbers or details.`;
        }
        
        if (combinedOutput.includes('type') || combinedOutput.includes('object')) {
            let errorMsg = `PDDLsam Type Error: There's a type mismatch in your domain or problem file.

📚 Common issues:
   • Using objects that aren't declared in :objects
   • Type mismatch between domain and problem
   • Forgot to declare types in the :types section`;

            if (details.translatorErrors && details.translatorErrors.length > 0) {
                errorMsg += '\n\n🔍 Specific errors found:\n';
                details.translatorErrors.forEach(err => {
                    errorMsg += `   • ${err}\n`;
                });
            }

            errorMsg += `
   
💡 Tip: Verify that:
   - All objects in :init and :goal are declared in :objects
   - Object types match what's defined in the domain
   - Types are properly declared in the domain's :types section`;
            
            return errorMsg;
        }
    }
    
    // Unsolvable problem - now with specific details
    if (combinedOutput.includes('unsolvable') || combinedOutput.includes('no solution') || 
        combinedOutput.includes('search space exhausted') || combinedOutput.includes('completely explored') ||
        combinedOutput.includes('dead end')) {
        
        let errorMsg = `Problem is Unsolvable: The planner couldn't find a valid plan.\n\n`;
        
        // Check for zero operators first (empty/incomplete actions)
        if (details.translatorOperators === 0) {
            errorMsg += `🎯 Specific Issue: ZERO USABLE ACTIONS (Translator operators: 0)
   Your domain has NO actions that the planner can use!\n\n`;
            errorMsg += `📋 This usually means:
   • Actions have EMPTY parameters: :parameters ()
   • Actions have EMPTY preconditions: :precondition (and)
   • Actions have EMPTY effects: :effect (and)
   • All actions are incomplete or not fully defined\n\n`;
            errorMsg += `💡 What to do:
   1. Check EVERY action in your domain - are they fully defined?
   2. Each action MUST have:
      - Parameters: :parameters (?obj - type)
      - Preconditions: :precondition (and (some-predicate))
      - Effects: :effect (and (some-change))
   3. Look for TODO comments - did you forget to implement actions?
   4. Even if action syntax is valid, empty actions are useless!\n\n`;
            errorMsg += `✅ Example of a COMPLETE action:
   (:action pick-up
       :parameters (?obj - object ?loc - location)
       :precondition (and (at ?obj ?loc) (empty-hand))
       :effect (and (holding ?obj) (not (at ?obj ?loc)) (not (empty-hand)))
   )`;
        }
        // Add specific unsolvability reason
        else if (details.unsolvableReason === 'initial_dead_end') {
            errorMsg += `🎯 Specific Issue: The initial state is a DEAD END
   This means your starting state violates some constraint or makes it impossible
   to apply any actions right from the start.\n\n`;
            
            // Also check if very few operators exist
            if (details.translatorOperators !== undefined && details.translatorOperators < 5) {
                errorMsg += `⚠️  Only ${details.translatorOperators} usable action(s) detected!
   Some of your actions may be incomplete or not instantiable.\n\n`;
            }
            
            errorMsg += `💡 What to check:
   1. Look at your initial state (:init) - are all required predicates present?
   2. Check action preconditions - can ANY action be applied in the initial state?
   3. Verify you haven't accidentally negated something that should be true initially
   4. Make sure your initial state has the resources needed (e.g., objects at locations)`;
        } else if (details.unsolvableReason === 'exhausted_search' || details.unsolvableReason === 'complete_exploration') {
            errorMsg += `🎯 Specific Issue: Search space COMPLETELY EXPLORED without finding the goal
   The planner tried all possible action sequences but couldn't reach your goal.\n\n`;
            
            if (details.searchStats) {
                errorMsg += `📊 Search Statistics:
   • States expanded: ${details.searchStats.expanded}
   • States evaluated: ${details.searchStats.evaluated}
   • States generated: ${details.searchStats.generated}\n\n`;
            }
            
            errorMsg += `💡 What this means:
   1. Your goal state is UNREACHABLE from the initial state
   2. Your actions cannot create the predicates/conditions needed for the goal
   3. There may be a logical gap in your action definitions\n\n`;
            errorMsg += `🔧 Debugging steps:
   1. Check if your actions can actually produce the predicates in :goal
   2. Trace backwards: What action would make the goal true? Can that action ever fire?
   3. Look for missing actions - do you need an action to bridge the gap?
   4. Verify action effects actually add/remove the right predicates`;
        } else if (details.unsolvableReason === 'no_successors') {
            errorMsg += `🎯 Specific Issue: No successor states can be generated
   The planner cannot find any actions that can be applied.\n\n`;
            errorMsg += `💡 What to check:
   1. Are your action preconditions too restrictive?
   2. Does your initial state satisfy at least one action's preconditions?
   3. Check for contradictory preconditions (e.g., requiring both X and (not X))`;
        } else {
            // Generic unsolvable with search stats if available
            if (details.searchStats) {
                errorMsg += `📊 Search Statistics:
   • States expanded: ${details.searchStats.expanded}
   • States evaluated: ${details.searchStats.evaluated}
   • States generated: ${details.searchStats.generated}\n\n`;
                
                if (details.searchStats.expanded === 0) {
                    errorMsg += `⚠️  Zero states expanded means no actions could be applied from the initial state!\n\n`;
                } else if (details.searchStats.expanded < 10) {
                    errorMsg += `⚠️  Very few states explored suggests actions are too restrictive or missing.\n\n`;
                }
            }
            
            // Check translator operators
            if (details.translatorOperators !== undefined) {
                errorMsg += `📊 Translator Info:
   • Usable actions: ${details.translatorOperators}\n\n`;
                
                if (details.translatorOperators === 0) {
                    errorMsg += `⚠️  ZERO usable actions! Your actions may have empty parameters, preconditions, or effects.\n\n`;
                } else if (details.translatorOperators < 3) {
                    errorMsg += `⚠️  Very few usable actions! Some actions may be incomplete or not instantiable.\n\n`;
                }
            }
            
            errorMsg += `📚 This could mean:
   • The goal state cannot be reached from the initial state
   • Your actions don't provide the necessary transitions
   • Missing predicates in :init or :goal
   • Action effects don't match what's needed to achieve the goal\n\n`;
            errorMsg += `💡 Debugging tips:
   1. Manually trace: Can you describe steps from init to goal?
   2. Check each goal predicate - which action makes it true?
   3. Work backwards from the goal - what must be true before?
   4. Simplify the goal temporarily to test if the domain works at all`;
        }
        
        return errorMsg;
    }
    
    // Incomplete domain (common student mistake)
    if (combinedOutput.includes('empty') || combinedOutput.includes('undefined')) {
        let errorMsg = `Incomplete Domain Definition: Your domain appears to be missing required information.\n\n`;
        
        if (details.specificErrors?.includes('undefined_predicate')) {
            errorMsg += `🎯 Specific Issue: UNDEFINED PREDICATE
   Your problem file uses a predicate that isn't defined in the domain.\n\n`;
        }
        if (details.specificErrors?.includes('undeclared_object')) {
            errorMsg += `🎯 Specific Issue: UNDECLARED OBJECT
   Your problem file references an object that isn't listed in :objects.\n\n`;
        }
        
        if (details.translatorErrors && details.translatorErrors.length > 0) {
            errorMsg += '🔍 Specific errors found:\n';
            details.translatorErrors.forEach(err => {
                errorMsg += `   • ${err}\n`;
            });
            errorMsg += '\n';
        }
        
        errorMsg += `📚 Common issues:
   • Actions with empty parameters: :parameters ()
   • Actions with empty preconditions: :precondition (and)
   • Actions with empty effects: :effect (and)
   • Predicates in problem file not defined in domain
   • Objects in problem file not declared in :objects section
   
💡 Solution: Complete all action definitions with proper:
   - Parameters (the objects the action works with)
   - Preconditions (what must be true to use this action)
   - Effects (what changes when this action is used)
   
Example:
   (:action pick-up
       :parameters (?obj - object ?loc - location)
       :precondition (and (at ?obj ?loc) (handempty))
       :effect (and (holding ?obj) (not (at ?obj ?loc)) (not (handempty)))
   )`;
        
        return errorMsg;
    }
    
    // Generic error with helpful context
    let errorMsg = `PDDLsam Error: Something went wrong while processing your PDDL files.\n\n`;
    
    if (details.translatorErrors && details.translatorErrors.length > 0) {
        errorMsg += '🔍 Specific errors detected:\n';
        details.translatorErrors.forEach(err => {
            errorMsg += `   • ${err}\n`;
        });
        errorMsg += '\n';
    }
    
    errorMsg += `📚 Quick checklist:
   ✓ Are all actions fully defined with parameters, preconditions, and effects?
   ✓ Do the domain and problem file reference the same domain name?
   ✓ Are all predicates used in the problem defined in the domain?
   ✓ Are all objects properly typed in the :objects section?
   
💡 Look at the detailed output above for specific error messages.
   If you're stuck, try commenting out parts of your domain to isolate the problem.`;
    
    return errorMsg;
}

/**
 * Run the Fast Downward planner
 */
export async function runPlanner(
    extensionPath: string,
    domainPath: string,
    problemPath: string,
    outputChannel: vscode.OutputChannel
): Promise<PlannerResult> {
    const startTime = Date.now();

    outputChannel.appendLine('='.repeat(60));
    outputChannel.appendLine('Starting PDDLsam Planner');
    outputChannel.appendLine('='.repeat(60));
    outputChannel.appendLine(`Domain: ${domainPath}`);
    outputChannel.appendLine(`Problem: ${problemPath}`);
    outputChannel.appendLine('');

    // Check Python availability
    const pythonCheck = await checkPythonAvailable();
    if (!pythonCheck.available) {
        const errorMsg = process.platform === 'win32'
            ? 'Python 3 is required but not found. Please install Python 3 from python.org and add it to your PATH.'
            : 'Python 3 is required but not found. Please ensure Python 3 is installed (run "python3 --version" to check).';
        
        outputChannel.appendLine(`ERROR: ${errorMsg}`);
        return {
            success: false,
            errorMessage: errorMsg
        };
    }

    outputChannel.appendLine(`Python found: ${pythonCheck.version}`);

    // Ensure executable permissions
    await ensureExecutablePermissions(extensionPath);

    // Determine which planner to use based on platform
    let usePyperplan = false;
    let pyperplanCommand = '';
    
    if (process.platform === 'win32') {
        // Windows: Use Pyperplan with automatic installation
        outputChannel.appendLine('Windows detected. Using Pyperplan planner.');
        
        let pyperplanCheck = await checkPyperplanAvailable();
        
        if (pyperplanCheck.available) {
            usePyperplan = true;
            pyperplanCommand = pyperplanCheck.command;
            outputChannel.appendLine(`✓ Pyperplan found: ${pyperplanCommand}`);
        } else {
            // Pyperplan not found - automatically install it
            outputChannel.appendLine('Installing Pyperplan automatically...');
            outputChannel.show(); // Show output panel for installation progress
            
            const installSuccess = await installPyperplanAutomatically(pythonCheck.command, outputChannel);
            
            if (installSuccess) {
                // Re-check if Pyperplan is now available
                pyperplanCheck = await checkPyperplanAvailable();
                if (pyperplanCheck.available) {
                    usePyperplan = true;
                    pyperplanCommand = pyperplanCheck.command;
                    outputChannel.appendLine(`✅ Pyperplan installed and ready: ${pyperplanCommand}`);
                    vscode.window.showInformationMessage('✅ Pyperplan installed successfully! You can now run PDDLsam planners.');
                } else {
                    // Installation seemed to succeed but still not available
                    outputChannel.appendLine('⚠️ Pyperplan was installed but is not accessible. Please restart VS Code and try again.');
                    vscode.window.showWarningMessage('Pyperplan was installed but may need VS Code restart to be accessible.');
                }
            } else {
                // Installation failed - show error with fallback instructions
                let errorMsg = `❌ Automatic installation failed.\n\n`;
                errorMsg += `🔧 FALLBACK OPTIONS:\n\n`;
                errorMsg += `Option 1 - Install Pyperplan manually:\n`;
                errorMsg += `  1. Open Command Prompt or PowerShell\n`;
                errorMsg += `  2. Run: pip install pyperplan\n`;
                errorMsg += `  3. Restart VS Code\n\n`;
                errorMsg += `Option 2 - Install Fast Downward:\n`;
                errorMsg += `  1. Install: Visual Studio with C++ tools, CMake, Python 3\n`;
                errorMsg += `  2. Clone: git clone https://github.com/aibasel/downward.git\n`;
                errorMsg += `  3. Build: cd downward && python build.py\n`;
                errorMsg += `  4. Copy fast-downward.py, driver/, and builds/ to:\n`;
                errorMsg += `     ${path.join(extensionPath, 'planners', 'win32')}\n\n`;
                errorMsg += `For detailed instructions, see:\n`;
                errorMsg += `${path.join(extensionPath, 'planners', 'win32', 'WINDOWS_SETUP.md')}`;
                
                outputChannel.appendLine(`ERROR: ${errorMsg}`);
                vscode.window.showErrorMessage('Automatic installation failed. See Output panel for fallback options.', 'Show Output')
                    .then(selection => {
                        if (selection === 'Show Output') {
                            outputChannel.show();
                        }
                    });
                
                return {
                    success: false,
                    errorMessage: errorMsg
                };
            }
        }
    } else {
        // macOS/Linux: Use Fast Downward
        const fastDownwardScript = getFastDownwardPath(extensionPath);
        
        try {
            await fs.access(fastDownwardScript);
            outputChannel.appendLine(`✓ Fast Downward found at: ${fastDownwardScript}`);
        } catch {
            let errorMsg = `Fast Downward planner not found at: ${fastDownwardScript}\n\n`;
            errorMsg += `Please ensure the planner binaries are included in the extension.\n`;
            errorMsg += `Expected location: ${fastDownwardScript}`;
            
            outputChannel.appendLine(`ERROR: ${errorMsg}`);
            vscode.window.showErrorMessage('Fast Downward planner not found. See Output panel for setup instructions.', 'Show Output')
                .then(selection => {
                    if (selection === 'Show Output') {
                        outputChannel.show();
                    }
                });
            
            return {
                success: false,
                errorMessage: errorMsg
            };
        }
    }

    // Prepare output directory and plan file (rename to solution.plan)
    const problemDir = path.dirname(problemPath);
    const planFilePath = path.join(problemDir, `solution.plan`);

    // Build the command
    let command: string;
    
    if (usePyperplan) {
        // Use Pyperplan for Windows with A* search strategy
        // Note: Pyperplan creates a .soln file automatically, we'll process it after
        command = `${pyperplanCommand} "${domainPath}" "${problemPath}" -s astar`;
        outputChannel.appendLine(`Using Pyperplan (Windows-compatible planner) with A* search`);
    } else {
        // Use Fast Downward with A* and LM-Cut heuristic (optimal planner, good for educational purposes)
        // Note: --plan-file must come BEFORE the input files
        const fastDownwardScript = getFastDownwardPath(extensionPath);
        command = `"${pythonCheck.command}" "${fastDownwardScript}" --plan-file "${planFilePath}" "${domainPath}" "${problemPath}" --search "astar(lmcut())"`;
        outputChannel.appendLine(`Using Fast Downward (optimal planner)`);
    }
    
    outputChannel.appendLine(`Executing: ${command}`);
    outputChannel.appendLine('');

    try {
        // Run the planner
        const { stdout, stderr } = await execAsync(command, {
            cwd: problemDir,
            timeout: 300000 // 5 minute timeout
        });

        const executionTime = Date.now() - startTime;

        // Log output
        if (stdout) {
            outputChannel.appendLine('Planner Output:');
            outputChannel.appendLine(stdout);
        }

        if (stderr) {
            outputChannel.appendLine('Planner Warnings/Info:');
            outputChannel.appendLine(stderr);
        }

        // Check if plan file was created
        let actualPlanPath = planFilePath;
        let rawPlanContent = '';
        
        if (usePyperplan) {
            // Pyperplan creates a .soln file next to the problem file
            const problemBaseName = path.basename(problemPath, '.pddl');
            const solnFilePath = path.join(problemDir, `${problemBaseName}.pddl.soln`);
            
            try {
                await fs.access(solnFilePath);
                rawPlanContent = await fs.readFile(solnFilePath, 'utf8');
                outputChannel.appendLine(`Found Pyperplan solution file: ${solnFilePath}`);
                
                // Extract only the action lines from the .soln file
                // Pyperplan's .soln file contains just the actions, one per line
                const lines = rawPlanContent.split('\n');
                const actionLines = lines.filter(line => {
                    const trimmed = line.trim();
                    return trimmed && 
                           !trimmed.startsWith(';') && 
                           trimmed.startsWith('(') && 
                           trimmed.endsWith(')');
                });
                rawPlanContent = actionLines.join('\n');
                
                // Clean up the .soln file after reading
                try {
                    await fs.unlink(solnFilePath);
                    outputChannel.appendLine(`Cleaned up temporary file: ${solnFilePath}`);
                } catch {
                    // Ignore cleanup errors
                }
            } catch {
                // .soln file not found - check stderr/stdout for errors
                const helpfulMsg = parseErrorAndSuggest(stderr, stdout);
                outputChannel.appendLine('');
                outputChannel.appendLine('='.repeat(60));
                outputChannel.appendLine(helpfulMsg);
                outputChannel.appendLine('='.repeat(60));
                return {
                    success: false,
                    errorMessage: helpfulMsg,
                    executionTime
                };
            }
        } else {
            // Fast Downward creates the plan file directly
            try {
                rawPlanContent = await fs.readFile(planFilePath, 'utf8');
            } catch {
                // Plan file not found - check if it's due to error or unsolvable
                const helpfulMsg = parseErrorAndSuggest(stderr, stdout);
                outputChannel.appendLine('');
                outputChannel.appendLine('='.repeat(60));
                outputChannel.appendLine(helpfulMsg);
                outputChannel.appendLine('='.repeat(60));
                return {
                    success: false,
                    errorMessage: helpfulMsg,
                    executionTime
                };
            }
        }
        
        try {
            // Count actions in the plan (lines that don't start with ';')
            const actionLines = rawPlanContent.split('\n').filter(line => 
                line.trim() && !line.trim().startsWith(';')
            );
            
            // Format the plan with timestamps
            const formattedPlan = formatPlanWithTimestamps(rawPlanContent, domainPath, problemPath);
            
            // Write formatted plan to solution.plan file
            await fs.writeFile(planFilePath, formattedPlan, 'utf8');
            
            outputChannel.appendLine('');
            outputChannel.appendLine('='.repeat(60));
            outputChannel.appendLine(`SUCCESS! Plan found with ${actionLines.length} actions`);
            outputChannel.appendLine(`Planner used: ${usePyperplan ? 'Pyperplan (Windows-compatible)' : 'Fast Downward'}`);
            outputChannel.appendLine(`Plan saved to: ${planFilePath}`);
            outputChannel.appendLine(`Execution time: ${(executionTime / 1000).toFixed(2)}s`);
            outputChannel.appendLine('='.repeat(60));

            return {
                success: true,
                planContent: formattedPlan,
                planFilePath,
                executionTime
            };
        } catch (readError: any) {
            // Error reading or processing plan file
            outputChannel.appendLine(`Error processing plan file: ${readError.message}`);
            const helpfulMsg = parseErrorAndSuggest(stderr, stdout);
            
            outputChannel.appendLine('');
            outputChannel.appendLine('='.repeat(60));
            outputChannel.appendLine(helpfulMsg);
            outputChannel.appendLine('='.repeat(60));

            return {
                success: false,
                errorMessage: helpfulMsg,
                executionTime
            };
        }
    } catch (error: any) {
        const executionTime = Date.now() - startTime;
        
        // Extract stderr and stdout from error if available
        const stderr = error.stderr || '';
        const stdout = error.stdout || '';
        
        // Get helpful error message
        const helpfulMsg = parseErrorAndSuggest(stderr, stdout);
        
        // Log the raw error output
        if (stdout) {
            outputChannel.appendLine('Planner Output:');
            outputChannel.appendLine(stdout);
            outputChannel.appendLine('');
        }
        
        if (stderr) {
            outputChannel.appendLine('Planner Error Output:');
            outputChannel.appendLine(stderr);
            outputChannel.appendLine('');
        }
        
        outputChannel.appendLine('='.repeat(60));
        outputChannel.appendLine(helpfulMsg);
        outputChannel.appendLine('='.repeat(60));

        return {
            success: false,
            errorMessage: helpfulMsg,
            executionTime
        };
    }
}


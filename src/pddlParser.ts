import * as fs from 'fs/promises';

export interface PDDLType {
    name: string;
    parent?: string;
}

export interface PDDLObject {
    name: string;
    type: string;
}

export interface PDDLPredicate {
    name: string;
    parameters: { name: string; type: string }[];
}

export interface PDDLFact {
    predicate: string;
    arguments: string[];
    negated?: boolean; // Optional for preconditions/effects
}

export interface PDDLAction {
    name: string;
    parameters: { name: string; type: string }[];
    preconditions: PDDLFact[];
    effects: PDDLFact[];
}

export interface PDDLDomainData {
    domainName: string;
    types: PDDLType[];
    predicates: PDDLPredicate[];
    actions: PDDLAction[];
}

export interface PDDLProblemData {
    problemName: string;
    domainName: string;
    objects: PDDLObject[];
    init: PDDLFact[];
    goal: PDDLFact[];
}

export interface PDDLPlanStep {
    timestamp: number;
    action: string;
    name?: string;
    args?: string[];
    state?: PDDLFact[]; // State after this action
}

/**
 * Remove comments from PDDL content
 */
function removeComments(content: string): string {
    return content.replace(/;[^\n]*/g, '');
}

/**
 * Parse PDDL types from domain file
 */
function parseTypes(content: string): PDDLType[] {
    const types: PDDLType[] = [];
    const typesMatch = content.match(/\(:types([^)]*(?:\([^)]*\)[^)]*)*)\)/s);
    
    if (!typesMatch) {
        return [{ name: 'object' }]; // Default type
    }

    const typesContent = typesMatch[1].trim();
    
    // Handle type hierarchy with dashes (e.g., location room - object)
    const tokens = typesContent.split(/\s+/).filter(t => t);
    let currentTypes: string[] = [];
    
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token === '-') {
            const parentType = tokens[i + 1];
            for (const typeName of currentTypes) {
                types.push({ name: typeName, parent: parentType });
            }
            currentTypes = [];
            i++; // Skip parent type
        } else {
            currentTypes.push(token);
        }
    }
    
    // Add remaining types without parent
    for (const typeName of currentTypes) {
        types.push({ name: typeName });
    }
    
    // Always include base 'object' type
    if (!types.find(t => t.name === 'object')) {
        types.unshift({ name: 'object' });
    }
    
    return types;
}

/**
 * Parse PDDL predicates from domain file
 */
function parsePredicates(content: string): PDDLPredicate[] {
    const predicates: PDDLPredicate[] = [];
    const predicatesMatch = content.match(/\(:predicates([^]*?)\n\s*\)/s);
    
    if (!predicatesMatch) {
        return predicates;
    }

    const predicatesContent = predicatesMatch[1];
    const predicateMatches = predicatesContent.matchAll(/\(([a-zA-Z0-9-_]+)([^)]*)\)/g);
    
    for (const match of predicateMatches) {
        const name = match[1].trim();
        const paramsStr = match[2].trim();
        const parameters: { name: string; type: string }[] = [];
        
        if (paramsStr) {
            // Parse parameters like ?x - type ?y - type
            const tokens = paramsStr.split(/\s+/).filter(t => t);
            let currentParams: string[] = [];
            
            for (let i = 0; i < tokens.length; i++) {
                const token = tokens[i];
                if (token === '-') {
                    const paramType = tokens[i + 1];
                    for (const paramName of currentParams) {
                        parameters.push({ name: paramName, type: paramType });
                    }
                    currentParams = [];
                    i++; // Skip type
                } else if (token.startsWith('?')) {
                    currentParams.push(token);
                }
            }
            
            // Add remaining parameters with default type
            for (const paramName of currentParams) {
                parameters.push({ name: paramName, type: 'object' });
            }
        }
        
        predicates.push({ name, parameters });
    }
    
    return predicates;
}

/**
 * Extract a balanced parenthesis block starting at the given index.
 */
function extractParenBlock(text: string, startIndex: number): { content: string; end: number } | null {
    const n = text.length;
    let depth = 0;
    let i = startIndex;
    if (text[i] !== '(') return null;
    for (; i < n; i++) {
        const ch = text[i];
        if (ch === '(') depth++;
        else if (ch === ')') {
            depth--;
            if (depth === 0) {
                return { content: text.slice(startIndex, i + 1), end: i + 1 };
            }
        }
    }
    return null;
}

/**
 * Split top-level S-expressions inside a surrounding (and ... ) block or any parentheses block
 */
function splitTopLevelLiterals(inner: string): string[] {
    const result: string[] = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === '(') {
            if (depth === 0) start = i;
            depth++;
        } else if (ch === ')') {
            depth--;
            if (depth === 0 && start >= 0) {
                result.push(inner.slice(start, i + 1));
                start = -1;
            }
        }
    }
    return result;
}

function parseSingleLiteral(lit: string): PDDLFact | null {
    const trimmed = lit.trim();
    if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) return null;
    const inside = trimmed.slice(1, -1).trim();
    if (inside.startsWith('not')) {
        // (not (pred args...))
        const idx = inside.indexOf('(');
        if (idx !== -1) {
            const inner = '(' + inside.slice(idx);
            const fact = parseSingleLiteral(inner);
            if (fact) return { ...fact, negated: true };
        }
        return null;
    }
    const tokens = inside.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    const predicate = tokens[0];
    const args = tokens.slice(1);
    return { predicate, arguments: args };
}

function parseLiterals(block: string): PDDLFact[] {
    // Expect either (and (...)(...)) or a single literal like (p a b) or (not (...))
    const trimmed = block.trim();
    if (!trimmed.startsWith('(')) return [];
    // Remove outer parens
    const outer = trimmed.slice(1, -1).trim();
    if (outer.toLowerCase().startsWith('and')) {
        const afterAnd = outer.slice(3).trim();
        // afterAnd should start with literals; rebuild parentheses
        const lits = splitTopLevelLiterals(afterAnd);
        return lits.map(parseSingleLiteral).filter((x): x is PDDLFact => !!x);
    } else {
        const fact = parseSingleLiteral(trimmed);
        return fact ? [fact] : [];
    }
}

function parseParameters(paramsStr: string): { name: string; type: string }[] {
    const parameters: { name: string; type: string }[] = [];
    const tokens = paramsStr.trim().split(/\s+/).filter(Boolean);
    let current: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === '-') {
            const ty = tokens[i + 1] || 'object';
            for (const p of current) parameters.push({ name: p, type: ty });
            current = [];
            i++;
        } else if (t.startsWith('?')) {
            current.push(t);
        }
    }
    for (const p of current) parameters.push({ name: p, type: 'object' });
    return parameters;
}

function extractActionBlocks(content: string): string[] {
    const blocks: string[] = [];
    let idx = 0;
    while (true) {
        const start = content.indexOf('(:action', idx);
        if (start === -1) break;
        // find the opening '(' that starts the action form
        const openIdx = content.lastIndexOf('(', start);
        const blockStart = openIdx !== -1 ? openIdx : start;
        // find matching closing paren for the action block
        const block = extractParenBlock(content, blockStart);
        if (!block) break;
        blocks.push(block.content);
        idx = block.end;
    }
    return blocks;
}

function parseAction(block: string): PDDLAction | null {
    // block like (:action name ... :parameters (...) :precondition (...) :effect (...))
    const nameMatch = block.match(/\(:action\s+([^\s()]+)/i);
    const name = nameMatch ? nameMatch[1].trim() : undefined;
    if (!name) return null;

    const findSection = (label: string): string | null => {
        const labelIdx = block.search(new RegExp(label + '\\s*\\(', 'i'));
        if (labelIdx === -1) return null;
        const parenIdx = block.indexOf('(', labelIdx);
        if (parenIdx === -1) return null;
        const sect = extractParenBlock(block, parenIdx);
        return sect ? sect.content : null;
    };

    const paramsBlock = findSection(':parameters');
    const preBlock = findSection(':precondition');
    const effBlock = findSection(':effect');

    const parameters = paramsBlock ? parseParameters(paramsBlock.slice(1, -1)) : [];
    const preconditions = preBlock ? parseLiterals(preBlock) : [];
    const effects = effBlock ? parseLiterals(effBlock) : [];

    return { name, parameters, preconditions, effects };
}

/**
 * Parse PDDL objects from problem file
 */
function parseObjects(content: string): PDDLObject[] {
    const objects: PDDLObject[] = [];
    const objectsMatch = content.match(/\(:objects([^)]*(?:\([^)]*\)[^)]*)*)\)/s);
    
    if (!objectsMatch) {
        return objects;
    }

    const objectsContent = objectsMatch[1].trim();
    const tokens = objectsContent.split(/\s+/).filter(t => t);
    let currentObjects: string[] = [];
    
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token === '-') {
            const objType = tokens[i + 1];
            for (const objName of currentObjects) {
                objects.push({ name: objName, type: objType });
            }
            currentObjects = [];
            i++; // Skip type
        } else {
            currentObjects.push(token);
        }
    }
    
    // Add remaining objects with default type
    for (const objName of currentObjects) {
        objects.push({ name: objName, type: 'object' });
    }
    
    return objects;
}

/**
 * Parse PDDL init facts from problem file
 */
function parseInit(content: string): PDDLFact[] {
    const facts: PDDLFact[] = [];
    const initMatch = content.match(/\(:init([^]*?)\)\s*\(:goal/s);
    
    if (!initMatch) {
        return facts;
    }

    const initContent = initMatch[1];
    const factMatches = initContent.matchAll(/\(([a-zA-Z0-9-_]+)([^)]*)\)/g);
    
    for (const match of factMatches) {
        const predicate = match[1].trim();
        const argsStr = match[2].trim();
        const args = argsStr ? argsStr.split(/\s+/).filter(t => t) : [];
        
        facts.push({ predicate, arguments: args });
    }
    
    return facts;
}

/**
 * Parse PDDL goal from problem file
 */
function parseGoal(content: string): PDDLFact[] {
    const facts: PDDLFact[] = [];
    const goalMatch = content.match(/\(:goal\s*\(and([^]*?)\)\s*\)/s) || 
                       content.match(/\(:goal([^]*?)\)\s*$/s);
    
    if (!goalMatch) {
        return facts;
    }

    const goalContent = goalMatch[1];
    const factMatches = goalContent.matchAll(/\(([a-zA-Z0-9-_]+)([^)]*)\)/g);
    
    for (const match of factMatches) {
        const predicate = match[1].trim();
        if (predicate === 'and' || predicate === 'not') continue; // Skip logic operators
        
        const argsStr = match[2].trim();
        const args = argsStr ? argsStr.split(/\s+/).filter(t => t) : [];
        
        facts.push({ predicate, arguments: args });
    }
    
    return facts;
}

/**
 * Parse domain file
 */
export async function parseDomain(domainPath: string): Promise<PDDLDomainData> {
    const content = await fs.readFile(domainPath, 'utf8');
    const cleanContent = removeComments(content);
    
    // Extract domain name
    const domainMatch = cleanContent.match(/\(define\s+\(domain\s+([^\)]+)\)/i);
    const domainName = domainMatch ? domainMatch[1].trim() : 'unknown';
    
    const types = parseTypes(cleanContent);
    const predicates = parsePredicates(cleanContent);
    
    // Parse actions (basic STRIPS-style)
    const actionBlocks = extractActionBlocks(cleanContent);
    const actions: PDDLAction[] = actionBlocks
        .map(parseAction)
        .filter((a): a is PDDLAction => !!a);
    
    return {
        domainName,
        types,
        predicates,
        actions
    };
}

/**
 * Parse problem file
 */
export async function parseProblem(problemPath: string): Promise<PDDLProblemData> {
    const content = await fs.readFile(problemPath, 'utf8');
    const cleanContent = removeComments(content);
    
    // Extract problem and domain names
    const problemMatch = cleanContent.match(/\(define\s+\(problem\s+([^\)]+)\)/i);
    const problemName = problemMatch ? problemMatch[1].trim() : 'unknown';
    
    const domainMatch = cleanContent.match(/\(:domain\s+([^\)]+)\)/i);
    const domainName = domainMatch ? domainMatch[1].trim() : 'unknown';
    
    const objects = parseObjects(cleanContent);
    const init = parseInit(cleanContent);
    const goal = parseGoal(cleanContent);
    
    return {
        problemName,
        domainName,
        objects,
        init,
        goal
    };
}

/**
 * Parse plan file
 */
export async function parsePlan(planPath: string): Promise<PDDLPlanStep[]> {
    const content = await fs.readFile(planPath, 'utf8');
    const steps: PDDLPlanStep[] = [];
    
    const lines = content.split('\n');
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(';')) continue;
        
        // Parse timestamp: action format
        const match = trimmed.match(/^([\d.]+):\s*(.+)$/);
        if (match) {
            const timestamp = parseFloat(match[1]);
            const action = match[2].trim();
            const { name, args } = parsePlanAction(action);
            steps.push({ timestamp, action, name, args });
        } else if (trimmed.match(/^\(/)) {
            // Plain action without timestamp
            const { name, args } = parsePlanAction(trimmed);
            steps.push({ timestamp: steps.length * 0.001, action: trimmed, name, args });
        }
    }
    
    return steps;
}

function parsePlanAction(actionStr: string): { name?: string; args?: string[] } {
    const s = actionStr.trim();
    // Expected forms: (move a b) or move a b
    let inside = s;
    if (s.startsWith('(') && s.endsWith(')')) inside = s.slice(1, -1).trim();
    const tokens = inside.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return {};
    const name = tokens[0];
    const args = tokens.slice(1);
    return { name, args };
}


import * as vscode from 'vscode';
import { parseDomain, parseProblem, parsePlan, PDDLDomainData, PDDLProblemData, PDDLPlanStep, PDDLType, PDDLAction, PDDLFact } from './pddlParser';

export class PDDLInsightsPanel {
    private panel: vscode.WebviewPanel | undefined;
    private readonly context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    async show(domainPath: string, problemPath: string, planPath?: string) {
        const domain = await parseDomain(domainPath);
        const problem = await parseProblem(problemPath);
        let plan: PDDLPlanStep[] = [];
        if (planPath) {
            try { plan = await parsePlan(planPath); } catch {}
        }

        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.Beside);
        } else {
            this.panel = vscode.window.createWebviewPanel(
                'pddlInsights',
                'PDDLsam Insights',
                vscode.ViewColumn.Beside,
                { enableScripts: true, retainContextWhenHidden: true }
            );
            this.panel.onDidDispose(() => { this.panel = undefined; });
        }

        const sim = this.simulate(domain, problem, plan);
        this.panel.webview.html = this.render(domain, problem, plan, sim);
    }

    dispose() {
        if (this.panel) this.panel.dispose();
    }

    private render(
        domain: PDDLDomainData,
        problem: PDDLProblemData,
        plan: PDDLPlanStep[],
        sim: { steps: any[]; goalTotal: number }
    ): string {
        return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PDDLsam Insights</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; background: var(--vscode-editor-background); color: var(--vscode-editor-foreground); padding: 14px; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 6px 0; }
    .tabs { display:flex; gap:8px; border-bottom:1px solid var(--vscode-panel-border); margin-bottom:10px; }
    .tab { border:none; background:transparent; padding:6px 8px; cursor:pointer; font-weight:600; color:inherit; border-bottom:2px solid transparent; }
    .tab.active { color: var(--vscode-textLink-foreground); border-bottom-color: var(--vscode-textLink-foreground); }
    .section { display:none; }
    .section.active { display:block; }
    .card { border:1px solid var(--vscode-panel-border); border-radius:6px; padding:10px; background: var(--vscode-editorWidget-background); margin-bottom:10px; }
    
    /* Type Hierarchy Graph Visualization */
    .type-graph-container { position: relative; min-height: 500px; padding: 20px; background: var(--vscode-editor-background); border: 1px solid var(--vscode-panel-border); border-radius: 8px; overflow: auto; }
    .type-graph { position: relative; width: 100%; min-height: 600px; }
    
    /* Nodes */
    .graph-node { position: absolute; padding: 10px 20px; border-radius: 20px; font-weight: 600; text-align: center; min-width: 80px; transform: translate(-50%, -50%); border: 2px solid; }
    .graph-node.type { background: #4a9eff; color: white; border-color: #3a7edf; }
    .graph-node.object { background: #ffd93d; color: #333; border-color: #e0b820; }
    
    /* SVG for arrows */
    .graph-svg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0; }
    .graph-arrow { stroke: #4a9eff; stroke-width: 2; fill: none; marker-end: url(#arrowhead-blue); }
    .graph-arrow.to-object { stroke: #ff9500; marker-end: url(#arrowhead-orange); }
    .arrow-label { font-size: 11px; font-weight: 600; fill: #4a9eff; }
    .arrow-label.to-object { fill: #ff9500; }
    
     /* State Visualization */
     .state-container { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
     .state-panel { border: 2px solid var(--vscode-panel-border); border-radius: 8px; padding: 12px; background: var(--vscode-input-background); }
     .state-panel.init { border-color: var(--vscode-terminal-ansiGreen); }
     .state-panel.goal { border-color: var(--vscode-terminal-ansiBlue); }
     .state-header { font-weight: 700; font-size: 16px; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--vscode-panel-border); }
     .state-header.init { color: var(--vscode-terminal-ansiGreen); }
     .state-header.goal { color: var(--vscode-terminal-ansiBlue); }
     .fact-list { display: flex; flex-direction: column; gap: 6px; }
     .fact-item { padding: 8px; background: var(--vscode-editor-background); border-radius: 4px; border-left: 3px solid var(--vscode-textLink-foreground); }
     .fact-name { font-weight: 600; margin-bottom: 4px; }
     .fact-args { display: flex; gap: 6px; flex-wrap: wrap; }
     .arg-chip { background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; }
    
    .kpi { display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:8px; margin-bottom:8px; }
    .kpi .box { text-align:center; padding:8px; border:1px solid var(--vscode-panel-border); border-radius:6px; }
    .kpi .val { font-weight:700; font-size:16px; }
    .timeline .step { display:flex; align-items:center; gap:8px; margin:6px 0; opacity:0.5; }
    .timeline .step.active { opacity:1; }
    .timeline .step.done { opacity:0.75; }
    .bubble { font-family: var(--vscode-editor-font-family, ui-monospace, Menlo, monospace); flex:1; border:1px solid var(--vscode-panel-border); border-radius:4px; padding:6px; background: var(--vscode-editor-background); }
    .pill { width:24px; height:24px; border-radius:50%; display:flex; align-items:center; justify-content:center; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-weight:700; font-size:11px; }
    .controls { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:8px; }
    .btn { padding:6px 10px; border-radius:4px; border:1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); cursor:pointer; font-weight:600; }
    .muted { opacity:0.7; font-size:12px; }
  </style>
</head>
<body>
  <h1>PDDLsam Insights</h1>
  <div class="tabs">
    <button class="tab active" data-tab="types">Types & Objects</button>
    <button class="tab" data-tab="state">State</button>
    ${plan.length ? '<button class="tab" data-tab="plan">Plan</button>' : ''}
  </div>

  <div id="types" class="section active">
    <div class="card">
      <div class="muted">Domain: <b>${domain.domainName}</b> • Problem: <b>${problem.problemName}</b></div>
      ${this.renderRelationalVisualization(domain, problem)}
    </div>
  </div>

  <div id="state" class="section">
    <div class="card">
      <div class="kpi">
        <div class="box"><div class="val">${problem.objects.length}</div><div class="muted">Objects</div></div>
        <div class="box"><div class="val">${problem.init.length}</div><div class="muted">Init facts</div></div>
        <div class="box"><div class="val">${problem.goal.length}</div><div class="muted">Goal facts</div></div>
      </div>
      ${this.renderStateVisualization(domain, problem)}
    </div>
  </div>

  ${plan.length ? `
  <div id="plan" class="section">
    <div class="card">
      <div class="controls">
        <button class="btn" id="prev">Previous</button>
        <button class="btn" id="play">Play</button>
        <button class="btn" id="pause">Pause</button>
        <button class="btn" id="next">Next</button>
        <div class="muted">Step <b id="cur">0</b> / ${plan.length}</div>
      </div>
      <div class="kpi">
        <div class="box"><div class="val" id="goal">0/${sim.goalTotal}</div><div class="muted">Goal satisfied</div></div>
      </div>
      <div id="details" class="card" style="margin:0 0 8px 0;"></div>
      <div class="timeline">
        ${plan.map((s, i) => `<div class="step" data-i="${i}"><div class="pill">${i+1}</div><div class="bubble">${s.action}</div></div>`).join('')}
      </div>
    </div>
  </div>
  ` : ''}

  <script>
    // Draw edges after nodes mount to compute exact centers
    const graphEl = document.querySelector('.type-graph');
    const edgesData = graphEl ? JSON.parse(graphEl.getAttribute('data-edges')||'[]') : [];
    const svg = document.querySelector('.graph-svg');
    const edgesGroup = svg ? svg.querySelector('.edges') : null;
    if (edgesGroup && graphEl) {
      const getCenter = (id) => {
        const el = Array.from(graphEl.querySelectorAll('.graph-node')).find(n => n.textContent === id.split(':')[1] && n.classList.contains(id.startsWith('type:') ? 'type' : 'object'));
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const parentRect = graphEl.getBoundingClientRect();
        const cx = rect.left - parentRect.left + rect.width/2;
        const cy = rect.top - parentRect.top + rect.height/2;
        return { cx, cy, rect };
      };
      edgesData.forEach(e => {
        const a = getCenter(e.from);
        const b = getCenter(e.to);
        if (!a || !b) return;
        // Straight line from bottom/top edge of source to top edge of target
        const x1 = a.cx;
        const y1 = a.cy + (e.from.startsWith('type:') ? a.rect.height/2 : -a.rect.height/2);
        const x2 = b.cx;
        const y2 = b.cy - b.rect.height/2;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('class', 'graph-arrow' + (e.isObject ? ' to-object' : ''));
        path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2);
        edgesGroup.appendChild(path);
      });
    }
    const tabs = document.querySelectorAll('.tab');
    tabs.forEach(t => t.addEventListener('click', (e) => {
      tabs.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
      const id = e.target.getAttribute('data-tab');
      document.getElementById(id).classList.add('active');
    }));

    const fInit = document.getElementById('f-init');
    const fGoal = document.getElementById('f-goal');
    const fText = document.getElementById('f-text');
    function applyFilters(){
      const si = fInit ? fInit.checked : true;
      const sg = fGoal ? fGoal.checked : true;
      const term = (fText && fText.value || '').toLowerCase();
      document.querySelectorAll('.fact').forEach(el => {
        const k = el.getAttribute('data-k');
        const t = (el.getAttribute('data-t')||'').toLowerCase();
        let vis = true;
        if(k==='init' && !si) vis=false;
        if(k==='goal' && !sg) vis=false;
        if(term && !t.includes(term)) vis=false;
        el.style.display = vis ? '' : 'none';
      });
    }
    if (fInit) fInit.addEventListener('change', applyFilters);
    if (fGoal) fGoal.addEventListener('change', applyFilters);
    if (fText) fText.addEventListener('input', applyFilters);
    applyFilters();

    const total = ${plan.length};
    const steps = ${JSON.stringify(sim.steps)};
    const goalTotal = ${sim.goalTotal};
    let cur = 0, playing = false, intv = null;
    function fmtFact(s){
      return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }
    function update(){
      document.querySelectorAll('.timeline .step').forEach((el, i) => {
        el.classList.remove('active','done');
        if (i < cur) el.classList.add('done');
        else if (i === cur) el.classList.add('active');
      });
      const info = steps[Math.min(cur, steps.length-1)];
      document.getElementById('cur') && (document.getElementById('cur').textContent = String(cur));
      document.getElementById('goal') && (document.getElementById('goal').textContent = (info ? info.goalSatisfied : 0) + '/' + goalTotal);
      const d = document.getElementById('details');
      if (!d) return;
      if (!info){ d.innerHTML = '<div class="muted">No details</div>'; return; }
      const preOk = info.applicable;
      const unmet = (info.unmetPreconditions||[]).map(x => '<li>'+fmtFact(x)+'</li>').join('');
      const adds = (info.adds||[]).map(x => '<li style="color: var(--vscode-terminal-ansiGreen);">+ '+fmtFact(x)+'</li>').join('');
      const dels = (info.dels||[]).map(x => '<li style="color: var(--vscode-terminal-ansiRed);">− '+fmtFact(x)+'</li>').join('');
      const unmetHtml = preOk ? '' : '<ul style="margin-top:6px; padding-left:16px;">' + unmet + '</ul>';
      const effectsHtml = (adds || dels) ? '<ul style="padding-left:16px;">' + adds + dels + '</ul>' : '<div class="muted">No state change</div>';
      d.innerHTML = '<div style="display:flex; gap:12px; flex-wrap:wrap;">'
        + '<div style="flex:1; min-width:240px;">'
        +   '<div style="font-weight:600; margin-bottom:6px;">Preconditions</div>'
        +   '<div>' + (preOk ? '<span style="color: var(--vscode-testing-iconPassed); font-weight:600;">All preconditions satisfied</span>' : '<span style="color: var(--vscode-editorError-foreground); font-weight:600;">Unmet preconditions</span>') + '</div>'
        +   unmetHtml
        + '</div>'
        + '<div style="flex:1; min-width:240px;">'
        +   '<div style="font-weight:600; margin-bottom:6px;">Effects</div>'
        +   effectsHtml
        + '</div>'
        + '</div>';
    }
    function next(){ if (cur < total) { cur++; update(); } }
    function prev(){ if (cur > 0) { cur--; update(); } }
    function play(){ if (playing) return; playing = true; intv = setInterval(() => { if (cur < total) next(); else pause(); }, 1000); }
    function pause(){ playing = false; if (intv) { clearInterval(intv); intv = null; } }
    document.getElementById('next') && document.getElementById('next').addEventListener('click', next);
    document.getElementById('prev') && document.getElementById('prev').addEventListener('click', prev);
    document.getElementById('play') && document.getElementById('play').addEventListener('click', play);
    document.getElementById('pause') && document.getElementById('pause').addEventListener('click', pause);
    if (total) update();
  </script>
</body>
</html>`;
    }

     private renderRelationalVisualization(domain: PDDLDomainData, problem: PDDLProblemData): string {
         // Build type hierarchy
         const typeBy = new Map<string, PDDLType>();
         for (const t of domain.types) typeBy.set(t.name, t);
         
         // Group objects by type
         const objsByType = new Map<string, string[]>();
         for (const obj of problem.objects) {
             const arr = objsByType.get(obj.type) || [];
             arr.push(obj.name);
             objsByType.set(obj.type, arr);
         }
         
         // Calculate depth for layout
         const depthBy = new Map<string, number>();
         const getDepth = (name: string): number => {
             if (depthBy.has(name)) return depthBy.get(name)!;
             const t = typeBy.get(name);
             if (name === 'object') { depthBy.set(name, 0); return 0; }
             if (!t || !t.parent || t.parent === 'object') { depthBy.set(name, 1); return 1; }
             const d = getDepth(t.parent) + 1;
             depthBy.set(name, d);
             return d;
         };
         for (const t of domain.types) getDepth(t.name);
         
         // Layout configuration
         const levelGap = 120;
         const nodeGapX = 200;
         const startY = 80;
         const startX = 400;
         
         // Group types by depth
         const levels = new Map<number, string[]>();
         for (const t of domain.types) {
             const d = depthBy.get(t.name) || 0;
             const arr = levels.get(d) || [];
             arr.push(t.name);
             levels.set(d, arr);
         }
         
         // Position type nodes
         const nodePos = new Map<string, { x: number; y: number }>();
         for (const [depth, types] of Array.from(levels.entries()).sort((a, b) => a[0] - b[0])) {
             types.sort((a, b) => a.localeCompare(b));
             const totalWidth = types.length * nodeGapX;
             types.forEach((typeName, idx) => {
                 const x = startX + idx * nodeGapX - (totalWidth / 2) + nodeGapX / 2;
                 const y = startY + depth * levelGap;
                 nodePos.set('type:' + typeName, { x, y });
             });
         }
         
         // Position object nodes below their types
         const maxTypeDepth = Math.max(...Array.from(depthBy.values()));
         const objectY = startY + (maxTypeDepth + 1) * levelGap;
         let objXOffset = 100;
         
         for (const [typeName, objects] of objsByType.entries()) {
             objects.sort((a, b) => a.localeCompare(b));
             objects.forEach(objName => {
                 nodePos.set('obj:' + objName, { x: objXOffset, y: objectY });
                 objXOffset += 150;
             });
         }
         
        // Build edges list (computed later in JS for precise anchors)
        const edges: { from: string; to: string; isObject: boolean }[] = [];
        for (const t of domain.types) {
            if (t.name !== 'object') {
                const parentName = t.parent || 'object';
                edges.push({ from: 'type:' + t.name, to: 'type:' + parentName, isObject: false });
            }
        }
        for (const [typeName, objects] of objsByType.entries()) {
            for (const objName of objects) {
                edges.push({ from: 'obj:' + objName, to: 'type:' + typeName, isObject: true });
            }
        }
         
         // Render nodes
         const nodesSvg = Array.from(nodePos.entries()).map(([id, pos]) => {
             const isType = id.startsWith('type:');
             const label = id.split(':')[1];
             const nodeClass = isType ? 'type' : 'object';
             return `<div class="graph-node ${nodeClass}" style="left: ${pos.x}px; top: ${pos.y}px; z-index: 1;">${label}</div>`;
         }).join('');
         
        return `
            <div class="type-graph-container">
                <div class="type-graph" data-edges='${JSON.stringify(edges)}'>
                    <svg class="graph-svg">
                        <defs>
                            <marker id="arrowhead-blue" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                                <polygon points="0 0, 10 3, 0 6" fill="#4a9eff" />
                            </marker>
                            <marker id="arrowhead-orange" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                                <polygon points="0 0, 10 3, 0 6" fill="#ff9500" />
                            </marker>
                        </defs>
                        <g class="edges"></g>
                    </svg>
                    ${nodesSvg}
                </div>
            </div>
        `;
     }

     private renderStateVisualization(domain: PDDLDomainData, problem: PDDLProblemData): string {
         const renderFacts = (facts: PDDLFact[]) => {
             return facts.map(f => `
                 <div class="fact-item">
                     <div class="fact-name">${f.predicate}</div>
                     ${f.arguments.length ? `
                         <div class="fact-args">
                             ${f.arguments.map(arg => `<span class="arg-chip">${arg}</span>`).join('')}
                         </div>
                     ` : ''}
                 </div>
             `).join('');
         };
 
         return `
             <div class="state-container">
                 <div class="state-panel init">
                     <div class="state-header init">Initial State</div>
                     <div class="fact-list">
                         ${renderFacts(problem.init)}
                     </div>
                 </div>
                 <div class="state-panel goal">
                     <div class="state-header goal">Goal State</div>
                     <div class="fact-list">
                         ${renderFacts(problem.goal)}
                     </div>
                 </div>
             </div>
         `;
    }

    private simulate(domain: PDDLDomainData, problem: PDDLProblemData, plan: PDDLPlanStep[]): { steps: any[]; goalTotal: number } {
        const actionBy = new Map<string, PDDLAction>();
        for (const a of domain.actions) actionBy.set(a.name.toLowerCase(), a);
        const state = new Set<string>();
        for (const f of problem.init) state.add(this.factKey(f));
        const goal = new Set<string>();
        for (const g of problem.goal) goal.add(this.factKey(g));
        const steps: any[] = [];
        for (let i = 0; i < plan.length; i++) {
            const st = plan[i];
            const name = (st.name || this.actName(st.action)).toLowerCase();
            const args = st.args || this.actArgs(st.action);
            const def = actionBy.get(name);
            if (!def) {
                steps.push({ index: i, timestamp: st.timestamp, action: st.action, applicable: false, unmetPreconditions: ['Unknown action: ' + name], adds: [], dels: [], goalSatisfied: this.goalCount(state, goal) });
                continue;
            }
            const bind = new Map<string, string>();
            for (let p = 0; p < def.parameters.length; p++) { const prm = def.parameters[p]?.name; const val = args[p]; if (prm && val) bind.set(prm, val); }
            const groundedPre = def.preconditions.map(f => this.ground(f, bind));
            const applicable = groundedPre.every(f => f.negated ? !state.has(this.factKey(f)) : state.has(this.factKey(f)));
            const unmet = applicable ? [] : groundedPre.filter(f => !(f.negated ? !state.has(this.factKey(f)) : state.has(this.factKey(f)))).map(f => this.factDisp(f));
            const groundedEff = def.effects.map(f => this.ground(f, bind));
            const adds: string[] = [], dels: string[] = [];
            for (const ef of groundedEff) {
                const k = this.factKey(ef);
                if (ef.negated) { if (state.has(k)) dels.push(this.factDisp(ef)); }
                else { if (!state.has(k)) adds.push(this.factDisp(ef)); }
            }
            if (applicable) {
                for (const ef of groundedEff) { const k = this.factKey(ef); if (ef.negated) state.delete(k); else state.add(k); }
            }
            steps.push({ index: i, timestamp: st.timestamp, action: st.action, applicable, unmetPreconditions: unmet, adds, dels, goalSatisfied: this.goalCount(state, goal) });
        }
        return { steps, goalTotal: goal.size };
    }

    private goalCount(state: Set<string>, goal: Set<string>): number { let c = 0; for (const g of goal) if (state.has(g)) c++; return c; }
    private factKey(f: PDDLFact): string { return `(${f.predicate} ${f.arguments.join(' ')})`; }
    private factDisp(f: PDDLFact): string { const base = this.factKey(f); return f.negated ? `(not ${base})` : base; }
    private ground(f: PDDLFact, b: Map<string,string>): PDDLFact { return { predicate: f.predicate, arguments: f.arguments.map(a => a.startsWith('?') ? (b.get(a) || a) : a), negated: f.negated }; }
    private actName(a: string): string { const s=a.trim(); const inner = s.startsWith('(')&&s.endsWith(')')?s.slice(1,-1).trim():s; return inner.split(/\s+/)[0]||inner; }
    private actArgs(a: string): string[] { const s=a.trim(); const inner = s.startsWith('(')&&s.endsWith(')')?s.slice(1,-1).trim():s; const t=inner.split(/\s+/).filter(Boolean); return t.slice(1); }
}



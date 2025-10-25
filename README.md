# Simple PDDL Extension

A lightweight VS Code extension for PDDL (Planning Domain Definition Language) with automatic planner setup MacOS, Windows and Linux

Perfect for students learning automated planning. It can be used offline after initial example run.

## Features

- **PDDL Syntax Highlighting**: Color-coded syntax for domain and problem files
- **Integrated Planner**: Platform-specific planners bundled - no complex setup needed
- **One-Click Planning**: Run planner with a single command
- **Plan Output**: Automatically generates `.plan` files with the solution
- **Unused Predicate Warnings**: Underlines predicates that are defined but never used (helps keep domains clean)
- **Educational Error Messages**: Helpful, student-friendly error messages with debugging tips
- **Complete Examples**: Includes working PDDL examples (blocksworld, cup-delivery)
- **Student Guide**: Comprehensive learning guide with exercises
- **Cross-Platform**: Works seamlessly on Windows and macOS
- **🎨 Beautiful Visualizations** 
  - Interactive type hierarchy showing objects connected to types
  - Visual initial state with all facts displayed as cards
  - Goal state visualization for clear understanding
  - **Animated plan execution** - watch your plan run step by step!
  - Perfect for learning, teaching, and debugging

## Requirements

- **Python 3**: Required to run planners
  - **macOS/Linux**: Usually pre-installed. Verify with `python3 --version`
  - **Windows**: Download from [python.org](https://www.python.org/downloads/) if not installed

## Installation

### macOS/Linux (Ready to Use)
1. Install the extension from the VS Code Marketplace (or install the `.vsix` file manually)
2. Ensure Python 3 is installed on your system
3. You're ready to go! Fast Downward is included. ✅

### Windows (Automatic Setup)
1. Install the extension from the VS Code Marketplace (or install the `.vsix` file manually)
2. Just run the planner using `Ctrl+Shift+P` → "PDDL: Run Planner"

## Usage

### Quick Start

1. Open a folder containing your PDDL files (domain and problem)
2. Open any `.pddl` file
3. Run the command:
   - **Command Palette** (`Ctrl+Shift+P` or `Cmd+Shift+P`): Type "PDDL: Run Planner"
   - **Right-click** in the editor: Select "PDDL: Run Planner"
4. The planner will automatically detect your domain and problem files
5. Click **"Visualize"** to see beautiful interactive visualizations! 🎨
   - Or view the generated plan in the `.plan` file

### 🎨 Using Visualizations

**After running the planner:**
1. Click "Visualize" in the success notification
2. Explore interactive tabs:
   - 📋 **Overview**: Statistics and predicate definitions
   - 🏗️ **Type Hierarchy**: See objects connected to types
   - 🎬 **Initial State**: All starting facts
   - 🎯 **Goal State**: Target conditions
   - 🎥 **Plan Execution**: Step-by-step animated plan!

**Anytime you want:**
- Right-click in a PDDL file → "PDDL: Visualize Domain & Problem"
- Command Palette → "PDDL: Visualize Domain & Problem"

### File Organization

The extension auto-detects PDDL files in your workspace:

```
your-project/
├── domain.pddl      (domain definition)
├── problem.pddl     (problem instance)
└── problem.plan     (generated plan - created after running planner)
```

**Note**: Keep your domain and problem files in the same directory.

### Multiple Files

If you have multiple domain or problem files in the same directory, the extension will prompt you to select which ones to use.

## 📚 Learning PDDL

**New to PDDL?** Use the **>PDDLsam: Learn PDDL** command to access:
- Step-by-step domain and problem writing guide
- Common mistakes and debugging tips
- Practice exercises with solutions
- Code examples and explanations

The extension provides **helpful error messages** specifically designed for students:
- Clear explanations of what went wrong
- Common causes of the error
- Actionable tips to fix the issue
- Examples of correct syntax

### ⚠️ Real-time Code Analysis

The extension automatically checks your PDDL files and provides warnings for:
- **Unused Predicates**: Yellow underlines on predicates defined but never used in actions, initial state, or goal
- Helps keep your domains clean and identify forgotten predicates
- Works across domain and problem files

## Examples

Check the `examples/` folder for working PDDL domains:
- **blocksworld**: Classic blocks stacking problem
- **cup-delivery**: Robot delivering items to people in rooms

## Example

Here's a simple blocksworld example:

**domain.pddl**:
```pddl
(define (domain blocksworld)
  (:requirements :strips)
  (:predicates (on ?x ?y) (ontable ?x) (clear ?x) (holding ?x) (handempty))
  
  (:action pick-up
    :parameters (?x)
    :precondition (and (clear ?x) (ontable ?x) (handempty))
    :effect (and (holding ?x) (not (clear ?x)) (not (ontable ?x)) (not (handempty))))
  
  (:action put-down
    :parameters (?x)
    :precondition (holding ?x)
    :effect (and (clear ?x) (ontable ?x) (handempty) (not (holding ?x))))
  
  (:action stack
    :parameters (?x ?y)
    :precondition (and (holding ?x) (clear ?y))
    :effect (and (on ?x ?y) (clear ?x) (handempty) (not (holding ?x)) (not (clear ?y))))
  
  (:action unstack
    :parameters (?x ?y)
    :precondition (and (on ?x ?y) (clear ?x) (handempty))
    :effect (and (holding ?x) (clear ?y) (not (on ?x ?y)) (not (clear ?x)) (not (handempty)))))
```

**problem.pddl**:
```pddl
(define (problem bw-simple)
  (:domain blocksworld)
  (:objects a b c)
  (:init (ontable a) (ontable b) (ontable c) (clear a) (clear b) (clear c) (handempty))
  (:goal (and (on a b) (on b c))))
```

Run "PDDL: Run Planner" and get your solution!

## Output

The extension creates a `.plan` file containing the sequence of actions:

```
(pick-up c)
(stack c b)
(pick-up a)
(stack a b)
; cost = 4 (unit cost)
```

## Troubleshooting

The extension provides **educational error messages** that help you understand and fix issues. The error messages include:
- 📚 What the error means
- 💡 Common causes and solutions
- ✓ Checklists to debug the problem
- 🔍 Examples of correct syntax

### Python Not Found

**Error**: "Python 3 is required but not found"

**Solution**:
- **Windows**: Install Python 3 from [python.org](https://www.python.org/downloads/). During installation, check "Add Python to PATH"
- **macOS**: Python 3 is usually pre-installed. If not, install with `brew install python3` or from python.org

Verify installation:
```bash
python3 --version
# or on Windows:
python --version
```

### Incomplete Actions (Common Student Error)

If your actions have empty parameters, preconditions, or effects, the extension will show:

```
Incomplete Domain Definition: Your domain appears to be missing required information.

📚 Common issues:
   • Actions with empty parameters: :parameters ()
   • Actions with empty preconditions: :precondition (and)
   • Actions with empty effects: :effect (and)
   
💡 Solution: Complete all action definitions with proper:
   - Parameters (the objects the action works with)
   - Preconditions (what must be true to use this action)
   - Effects (what changes when this action is used)
   
Example:
   (:action pick-up
       :parameters (?obj - object ?loc - location)
       :precondition (and (at ?obj ?loc) (handempty))
       :effect (and (holding ?obj) (not (at ?obj ?loc)) (not (handempty)))
   )
```

### No Plan Found

**Error**: "Problem is Unsolvable"

The extension now provides **specific, actionable error messages** including:
- **Exact unsolvability type**: Initial dead end, exhausted search, or no successors
- **Search statistics**: How many states were explored before giving up
- **Specific planner errors**: Undefined predicates, undeclared objects, type mismatches
- **Targeted debugging steps**: Based on the specific issue detected

**Example Enhanced Error:**
```
🎯 Specific Issue: Search space COMPLETELY EXPLORED without finding the goal

📊 Search Statistics:
   • States expanded: 47
   • States evaluated: 48
   • States generated: 95

💡 What this means:
   1. Your goal state is UNREACHABLE from the initial state
   2. Your actions cannot create the predicates needed for the goal
```

### Files Not Detected

**Error**: "Could not find domain and problem PDDL files"

**Solution**:
- Ensure both files are in the same directory
- Check that files have `.pddl` extension
- Domain file should contain `(define (domain ...)`
- Problem file should contain `(define (problem ...)`

### Planner Times Out

If your problem is very complex, the planner may take a long time or time out (5 minute limit).

**Solutions**:
- Simplify your problem
- Reduce the number of objects
- Check if there are any obvious inefficiencies in your domain definition

## Technical Details

### Planner

This extension uses **Fast Downward**, an award-winning classical planning system:
- Search algorithm: A* with LM-Cut heuristic
- Produces optimal plans (shortest number of actions)
- Timeout: 5 minutes

### Supported PDDL Features

Fast Downward supports PDDL 2.1+, including:
- STRIPS
- Typing
- Negative preconditions
- Disjunctive preconditions
- Equality
- Existential and universal preconditions
- Numeric fluents (limited)
- Durative actions (limited)

## About

This extension was created to provide students with a simple, reliable way to practice PDDL without complex setup or dependency on online services.

Built by Samuel Owusu (https://github.com/owususamuel)

## License

MIT License

---

**Happy Planning! 🚀**


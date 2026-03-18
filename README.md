# Node Graph Editor

Interactive graph editor built with Vue 3, Pinia, PixiJS, and XState.

The app lets you create and edit node/link graphs, save named documents in local storage, import/export JSON, open focused slices of a graph, and run layout algorithms on selections.

## Stack

- Vue 3 + TypeScript
- Pinia for app/state management
- PixiJS for graph rendering and interaction
- XState for editor interaction state
- Vite for development and bundling

## Features

- Canvas-based graph editor with pan, zoom, marquee selection, and node dragging
- Slot-based connections with slot reuse validation
- Multiple relation types with editable labels and colors
- Named local documents plus JSON import/export
- Slice preview mode for focused editing of a subset of the graph
- Layout algorithms for selected nodes
- Blocking overlay and worker-backed processing for heavy document/slice loading flows
- Performance fixture for large-graph testing in `fixtures/`

## Getting Started

Requirements:

- Node.js 20+

Install dependencies:

```bash
npm install
```

Start the dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

Run TypeScript checks:

```bash
npm run typecheck
```

## Scripts

- `npm run dev`: Start Vite in development mode
- `npm run build`: Build the app
- `npm run preview`: Preview the built app
- `npm run typecheck`: Run `tsc`

## Project Structure

```text
src/
  components/         Vue UI components and modals
  composables/        Vue composables for editor bridge, shortcuts, hints
  constants/          Shared color and token constants
  graph/              Graph model, editor, rendering, layout, workers
    entities/         Node, slot, and connection view classes
    layout/           Layout algorithms
    state/            Interaction/highlight/editor state helpers
    workers/          Worker entry points and worker clients
  stores/             Pinia stores for graph, UI, and saved documents
  styles/             Shared panel styles
fixtures/
  performance-500-nodes.json
```

## Graph Data Format

The app reads and writes JSON with this shape:

```json
{
  "v": 1,
  "rt": [["depends_on", "#hex"]],
  "nd": [["node_id", "Title", "Description", [0, 0]]],
  "ln": [["from_node_id", "depends_on", "to_node_id"]],
  "cfg": {
    "name": "Document name",
    "desc": "Document description",
    "snap": 24,
    "snapOn": true,
    "io": ["#inputColor", "#outputColor"]
  }
}
```

Notes:

- `rt` contains relation types as `[label, color]`
- `nd` contains nodes as `[id, title, description, [x, y]]`
- `ln` contains links by readable node ids and relation labels when exported
- links may also contain endpoint slot metadata as a fourth item
- imported data is normalized and invalid slot-sharing links are removed with warnings

## Shortcuts

- `Cmd/Ctrl+Z`: Undo
- `Cmd/Ctrl+Shift+Z` or `Cmd/Ctrl+Y`: Redo
- `Cmd/Ctrl+C`: Copy selected nodes
- `Cmd/Ctrl+V`: Paste
- `Delete` / `Backspace`: Delete selection
- `Space` (hold): Pan
- `Cmd/Ctrl+0`: Fit graph to view
- `Cmd/Ctrl+=`: Zoom in
- `Cmd/Ctrl+-`: Zoom out
- `Cmd/Ctrl+A`: Select all nodes
- `Esc`: Clear selection
- `Ctrl+Wheel`: Zoom at cursor

## Documents and Persistence

- The working graph is persisted to local storage
- Named saved documents are stored separately in local storage
- Importing JSON and opening saved documents use a worker-backed loader
- Slice open/restore also uses a worker-backed loader path

## Development Notes

- The current default graph is a generated sample graph
- A reusable blocking overlay is used for heavy operations
- Worker files live in `src/graph/workers`
- Large graph work is still partially main-thread bound after worker processing because Pixi scene rebuilds remain local

## Known Issues

- `npm run build` passes
- `npm run typecheck` currently reports existing type errors in `src/components/ui/contextMenu.ts` and `src/composables/useEditorBridge.ts`

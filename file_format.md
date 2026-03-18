# File Format Reference

## Graph JSON Structure

The editor uses two JSON representations of graph data that share the same top-level shape but differ in how links reference nodes and relations.

- **ReadableGraphData** — human-friendly format used in exported files and document storage. Links use string IDs (`ReadableLinkTuple`).
- **GraphData** — internal runtime format. Links use numeric indices (`GraphLinkTuple`).

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `v` | `number` | yes | Schema version (currently `1`) |
| `rt` | `GraphRelationTuple[]` | yes | Relation type definitions |
| `nd` | `GraphNodeTuple[]` | yes | Node definitions |
| `ln` | `GraphLinkTuple[]` or `ReadableLinkTuple[]` | yes | Link definitions |
| `cfg` | `GraphConfig` | no | Editor configuration |

### GraphRelationTuple

```
[label: string, color: string]
```

A bare string label is also accepted during normalization — a default color from the palette will be assigned.

Default color palette: `#5aa9ff`, `#ff9f6e`, `#9d7bff`, `#59d5b0`, `#ff6f91`, `#f2c14e` (cycles by index).

### GraphNodeTuple

```
[id: string, title: string, description: string, pos: [x: number, y: number]]
```

- `id` — unique string identifier (must be non-empty, no duplicates).
- `pos` — may be omitted or `null` in file input; `normalizeGraphData` will auto-layout unpositioned nodes.

### Link Tuples

**GraphLinkTuple** (internal):
```
[from: number, rel: number, to: number, endpoints?: LinkEndpointTuple | null]
```
All values are zero-based indices into `nd` and `rt` respectively.

**ReadableLinkTuple** (readable/exported):
```
[from: string, rel: string, to: string, endpoints?: LinkEndpointTuple | null]
```
`from`/`to` are node IDs, `rel` is a relation label. Both formats are accepted by `normalizeGraphData`.

**LinkEndpointTuple** (optional):
```
[
  source: [side: "top" | "right" | "bottom" | "left", slot: number] | null,
  target: [side: "top" | "right" | "bottom" | "left", slot: number] | null
]
```
When present, this pins a link endpoint to a specific node side and slot index. This is how manual rerouting is now persisted across rebuilds, save/load, and copy/paste.

### GraphConfig

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `name` | `string` | `""` | Graph name |
| `desc` | `string` | `""` | Graph description |
| `snap` | `number` | `24` | Grid snap size in pixels |
| `snapOn` | `boolean` | `true` | Whether grid snapping is enabled |
| `sl` | `[top, right, bottom, left]` | auto-derived from node size | Optional connector slot count override per node side |
| `io` | `[input, output]` | `["#d76c6c", "#4fd487"]` | Input/output connector colors |

When `cfg` is omitted entirely, defaults are applied for all sub-fields during normalization. Slot counts are derived automatically from node dimensions unless `cfg.sl` is provided as an explicit override.

---

## Document Metadata (DocumentMeta)

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | UUID (generated via `crypto.randomUUID()`) |
| `name` | `string` | User-given name |
| `createdAt` | `number` | Unix ms timestamp |
| `updatedAt` | `number` | Unix ms timestamp |

---

## localStorage Keys

| Key | Value Type | Description |
|-----|------------|-------------|
| `idle-game:graph` | `ReadableGraphData` | Current working graph (auto-saved on every change) |
| `idle-game:docs` | `DocumentMeta[]` | Document index |
| `idle-game:doc:<uuid>` | `ReadableGraphData` | Individual saved document |

---

## Load / Save Functions

### `src/stores/graph.ts`

| Name | Description |
|------|-------------|
| `loadFromStorage()` | Loads the current working graph from localStorage key `idle-game:graph`. Parses and normalizes the JSON. Returns `GraphData` or `null`. |
| `saveToFile()` | Exports the current graph as a `ReadableGraphData` JSON file download. Filename is derived from the graph name (falls back to `graph.json`). |
| `loadFromFile(file, editor)` | Reads a user-selected `.json` file, normalizes it via `normalizeGraphData`, and loads it into the editor. |
| `loadData(data, editor)` | Loads a `GraphData` object into the editor, replacing the current `GraphStore` instance and clearing undo/redo history. |
| `loadSample(editor)` | Loads the built-in sample graph into the editor, clearing undo/redo history. |

### `src/stores/documents.ts`

| Name | Description |
|------|-------------|
| `readIndex()` | Reads the document index from localStorage key `idle-game:docs`. Returns `DocumentMeta[]` (empty array on failure). |
| `persistIndex()` | Writes the current document index array to localStorage. |
| `saveDocument(name, data)` | Creates a new document with a random UUID, stores `ReadableGraphData` in localStorage under `idle-game:doc:<uuid>`, and appends metadata to the index. |
| `overwriteDocument(id, data, newName?)` | Overwrites an existing document's data and updates its `updatedAt` timestamp. Optionally updates the name. |
| `loadDocument(id)` | Retrieves a document by UUID from localStorage and normalizes it into `GraphData`. Throws if not found. |
| `deleteDocument(id)` | Removes a document's data from localStorage and its entry from the index. |

### `src/graph/model.ts`

| Name | Description |
|------|-------------|
| `normalizeGraphData(input)` | Validates and converts any graph JSON input (readable or internal) into a canonical `GraphData` object. Resolves string IDs to numeric indices, auto-layouts nodes without positions, and checks for duplicate node IDs. |

---

## Example JSON

A minimal readable-format graph file:

```json
{
  "v": 1,
  "rt": [
    ["depends_on", "#5aa9ff"],
    ["produces", "#ff9f6e"]
  ],
  "nd": [
    ["mine",  "Iron Mine",  "Produces raw iron ore", [0, 0]],
    ["smelt", "Smelter",    "Smelts ore into ingots", [360, 0]],
    ["store", "Warehouse",  "Stores finished goods",  [720, 0]]
  ],
  "ln": [
    ["mine",  "produces",   "smelt"],
    ["smelt", "depends_on", "mine"],
    ["smelt", "produces",   "store"]
  ],
  "cfg": {
    "name": "Basic Production",
    "desc": "A minimal three-node production chain",
    "snap": 24,
    "snapOn": true,
    "io": ["#d76c6c", "#4fd487"]
  }
}
```

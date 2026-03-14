export function createNodeDetails(): HTMLElement {
  const section = document.createElement('section')
  section.className = 'panel'
  section.innerHTML = `
    <h2>Node</h2>
    <div class="field">
      <label for="node-id">ID</label>
      <input id="node-id" data-field="node-id" type="text" />
    </div>
    <div class="field">
      <label for="node-title">Title</label>
      <input id="node-title" data-field="node-title" type="text" />
    </div>
    <div class="field">
      <label for="node-description">Description</label>
      <textarea id="node-description" data-field="node-description" rows="6"></textarea>
    </div>
    <div class="menu-divider"></div>
    <h2>Connections</h2>
    <div class="list-section">
      <h3>Outgoing</h3>
      <div class="link-list" data-field="outgoing-list"></div>
    </div>
    <div class="list-section">
      <h3>Incoming</h3>
      <div class="link-list" data-field="incoming-list"></div>
    </div>
  `
  return section
}

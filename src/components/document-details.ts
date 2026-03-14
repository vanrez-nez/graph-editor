export function createDocumentDetails(): HTMLElement {
  const section = document.createElement('section')
  section.className = 'panel'
  section.innerHTML = `
    <h2>Document</h2>
    <div class="field">
      <label for="doc-name">Name</label>
      <input id="doc-name" data-field="doc-name" type="text" placeholder="Untitled" />
    </div>
    <div class="field">
      <label for="doc-description">Description</label>
      <textarea id="doc-description" data-field="doc-description" rows="3" placeholder="Add a description\u2026"></textarea>
    </div>
    <div class="menu-divider"></div>
    <h2>View</h2>
    <div class="view-controls">
      <button data-action="zoom-out">\u2212</button>
      <button data-action="fit">Fit</button>
      <button data-action="zoom-in">+</button>
    </div>
  `
  return section
}

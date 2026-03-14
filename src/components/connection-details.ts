import { createElement, Trash2 } from 'lucide'

export function createConnectionDetails(): HTMLElement {
  const section = document.createElement('section')
  section.className = 'panel'
  section.innerHTML = `
    <h2>Connection</h2>
    <div class="field">
      <label>Relation</label>
      <input data-field="selection-relation" type="text" disabled />
    </div>
    <div class="field">
      <label>From / To</label>
      <input data-field="selection-connection" type="text" disabled />
    </div>
    <button class="wide-button remove-btn" data-action="remove-link"></button>
  `
  const removeBtn = section.querySelector('[data-action="remove-link"]')!
  removeBtn.appendChild(createElement(Trash2))
  return section
}

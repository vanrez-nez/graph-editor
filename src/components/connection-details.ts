import { createElement, Trash2, ArrowLeft } from 'lucide'

export function createConnectionDetails(): HTMLElement {
  const section = document.createElement('section')
  section.className = 'panel'
  section.innerHTML = `
    <div class="panel-header">
      <button class="back-btn" data-action="back-to-node" hidden></button>
      <h2>Connection</h2>
    </div>
    <div class="connection-chain-display" data-field="connection-chain"></div>
    <div class="field">
      <label for="selection-relation">Relation</label>
      <div class="inline-row">
        <input id="selection-relation" data-field="selection-relation" type="text" list="relation-options" autocomplete="off" />
        <datalist id="relation-options" data-field="relation-datalist"></datalist>
        <button class="remove-btn" data-action="remove-link"></button>
      </div>
    </div>
  `
  const backBtn = section.querySelector('[data-action="back-to-node"]')!
  backBtn.appendChild(createElement(ArrowLeft))
  const removeBtn = section.querySelector('[data-action="remove-link"]')!
  removeBtn.appendChild(createElement(Trash2))
  return section
}

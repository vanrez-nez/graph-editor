function createMenuPanel(): HTMLElement {
  const panel = document.createElement('div')
  panel.className = 'panel'
  panel.innerHTML = `
    <div class="sidebar-actions">
      <button data-action="load">Load JSON</button>
      <button data-action="save">Save JSON</button>
      <button data-action="sample">Sample Graph</button>
    </div>
    <div class="menu-divider"></div>
    <label class="menu-snap-row">
      <input data-field="snap-on" type="checkbox" /> Snap to grid
    </label>
    <div class="menu-snap-size">
      <label>Grid size</label>
      <input data-field="snap-size" type="number" min="1" step="1" />
    </div>
  `
  return panel
}

export function createSidebar(): HTMLElement {
  const aside = document.createElement('aside')
  aside.className = 'sidebar'

  const closeBtn = document.createElement('button')
  closeBtn.className = 'sidebar-close'
  closeBtn.setAttribute('data-action', 'sidebar-close')
  closeBtn.setAttribute('aria-label', 'Close sidebar')
  closeBtn.textContent = '\u2039'
  aside.appendChild(closeBtn)

  aside.appendChild(createMenuPanel())
  return aside
}

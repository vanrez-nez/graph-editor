export function createMenu(): HTMLElement {
  const container = document.createElement('div')
  container.className = 'menu-anchor'
  container.innerHTML = `
    <button class="menu-trigger" data-action="menu-toggle" aria-label="Menu">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <line x1="3" y1="4" x2="15" y2="4" />
        <line x1="3" y1="9" x2="15" y2="9" />
        <line x1="3" y1="14" x2="15" y2="14" />
      </svg>
    </button>
  `
  return container
}

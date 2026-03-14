export function createContainerPanel(): HTMLElement {
  const aside = document.createElement('aside')
  aside.className = 'container-panel'
  aside.innerHTML = `
    <button class="container-panel-toggle" data-action="toggle-panel">\u203A</button>
    <div class="container-panel-content"></div>
  `
  return aside
}

import { onBeforeUnmount } from 'vue'
import { useUIStore } from '../stores/ui'
import { shortcuts } from '../shortcuts/shortcuts'

export function useStatusHint(text: string, shortcutId?: string) {
  const ui = useUIStore()
  let activeGen: number | null = null

  let display = text
  if (shortcutId) {
    const sc = shortcuts.find(s => s.id === shortcutId)
    if (sc) display = `${text}  [${sc.displayKey}]`
  }

  function onMouseenter() {
    activeGen = ui.setHint(display)
  }

  function onMouseleave() {
    if (activeGen !== null) {
      ui.clearHint(activeGen)
      activeGen = null
    }
  }

  onBeforeUnmount(() => {
    if (activeGen !== null) {
      ui.clearHint(activeGen)
      activeGen = null
    }
  })

  return { mouseenter: onMouseenter, mouseleave: onMouseleave }
}

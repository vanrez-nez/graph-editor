import { onBeforeUnmount } from 'vue'
import { useUIStore } from '../stores/ui'

export function useStatusHint(text: string) {
  const ui = useUIStore()
  let activeGen: number | null = null

  function onMouseenter() {
    activeGen = ui.setHint(text)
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

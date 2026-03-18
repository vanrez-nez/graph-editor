export function debounce<T extends (...args: unknown[]) => void>(fn: T, ms: number): T & { cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const debounced = ((...args: unknown[]) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }) as T & { cancel(): void }
  debounced.cancel = () => clearTimeout(timer)
  return debounced
}

const dtf = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
})

export function formatTimeAgo(epochMs: number): string {
  const diff = Date.now() - epochMs
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return dtf.format(epochMs)
}

export interface BlockingOverlayController {
  showBlockingOverlay: (title: string, message: string) => void
  hideBlockingOverlay: () => void
}

export function nextPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve())
    })
  })
}

export async function runBlockingOverlayTask<T>(
  overlay: BlockingOverlayController,
  title: string,
  message: string,
  task: () => T | Promise<T>,
) {
  overlay.showBlockingOverlay(title, message)
  await nextPaint()
  try {
    return await task()
  } finally {
    overlay.hideBlockingOverlay()
  }
}

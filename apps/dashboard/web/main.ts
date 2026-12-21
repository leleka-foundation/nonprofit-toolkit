/**
 * Page entry point.
 */
import { startApp } from './app'

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const root = document.getElementById('app')
if (root !== null) {
  startApp(root, {
    window,
    fetchFn: (url, init) => fetch(url, init),
    storage: storage(),
  })
}

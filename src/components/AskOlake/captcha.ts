const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const STORAGE_KEY = 'ask-olake-pass'

let script: Promise<void> | undefined

function loadTurnstile(): Promise<void> {
  script ??= new Promise((resolve, reject) => {
    const element = document.createElement('script')
    element.src = SCRIPT
    element.async = true
    element.onload = () => resolve()
    element.onerror = () => {
      script = undefined
      reject(new Error('The captcha could not be loaded.'))
    }
    document.head.appendChild(element)
  })
  return script
}

const CLOSED = 'The robot check was closed. Please ask again.'

let closeShown: (() => void) | undefined

function turnstileToken(
  siteKey: string,
  host: HTMLElement | null,
  signal: AbortSignal
): Promise<string> {
  const turnstile = (window as any).turnstile
  return new Promise((resolve, reject) => {
    if (signal.aborted || !host?.isConnected) return reject(new Error(CLOSED))
    const box = document.createElement('div')
    box.style.cssText = 'display:flex;justify-content:center;padding:12px 12px 0'
    host.appendChild(box)
    const finish = (settle: () => void) => {
      closeShown = undefined
      signal.removeEventListener('abort', close)
      turnstile.remove(id)
      box.remove()
      settle()
    }
    const close = () => finish(() => reject(new Error(CLOSED)))
    closeShown = close
    signal.addEventListener('abort', close)
    const id = turnstile.render(box, {
      'sitekey': siteKey,
      'appearance': 'interaction-only',
      'callback': (token: string) => finish(() => resolve(token)),
      'error-callback': () => finish(() => reject(new Error('The captcha check failed.')))
    })
  })
}

export function closeCaptcha(): void {
  closeShown?.()
}

export function forgetPass(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {}
}

export async function getPass(
  apiUrl: string,
  siteKey: string,
  host: () => HTMLElement | null,
  signal: AbortSignal
): Promise<string | undefined> {
  if (!siteKey) return undefined
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY)
    if (saved && Number(saved.split('.')[0]) > Date.now() / 1000 + 60) return saved
  } catch {}
  await loadTurnstile()
  const response = await fetch(`${apiUrl}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: await turnstileToken(siteKey, host(), signal) })
  })
  if (!response.ok) throw new Error("Couldn't confirm that you are not a robot. Please try again.")
  const { pass } = await response.json()
  try {
    sessionStorage.setItem(STORAGE_KEY, pass)
  } catch {}
  return pass
}

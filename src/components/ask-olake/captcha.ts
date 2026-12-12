const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const PASS_KEY = 'ask-olake-pass'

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

let cancelShown: (() => void) | undefined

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
    const closeBox = (settle: () => void) => {
      cancelShown = undefined
      signal.removeEventListener('abort', cancel)
      turnstile.remove(id)
      box.remove()
      settle()
    }
    const cancel = () => closeBox(() => reject(new Error(CLOSED)))
    cancelShown = cancel
    signal.addEventListener('abort', cancel)
    const id = turnstile.render(box, {
      'sitekey': siteKey,
      'appearance': 'interaction-only',
      'callback': (token: string) => closeBox(() => resolve(token)),
      'error-callback': () => closeBox(() => reject(new Error('The captcha check failed.')))
    })
  })
}

export function closeCaptcha(): void {
  cancelShown?.()
}

export function forgetPass(): void {
  try {
    sessionStorage.removeItem(PASS_KEY)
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
    const saved = sessionStorage.getItem(PASS_KEY)
    if (saved && Number(saved.split('.')[0]) > Date.now() / 1000 + 60) return saved
  } catch {}
  await loadTurnstile()
  const response = await fetch(`${apiUrl}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: await turnstileToken(siteKey, host(), signal) }),
    signal
  })
  if (!response.ok) throw new Error("Couldn't confirm that you are not a robot. Please try again.")
  const { pass } = await response.json()
  try {
    sessionStorage.setItem(PASS_KEY, pass)
  } catch {}
  return pass
}

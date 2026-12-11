const WAIT_MS = 500
const TRIES = 20

export const loading = (error: unknown) => /long-running import/.test(String(error))

export async function whenReady<T>(run: () => Promise<T>): Promise<T> {
  for (let left = TRIES; ; left--) {
    try {
      return await run()
    } catch (error) {
      if (!left || !loading(error)) throw error
      await new Promise((done) => setTimeout(done, WAIT_MS))
    }
  }
}

export class Semaphore {
  private queue = new Set<() => void>()

  constructor(private resources: number, private readonly window: number) {}

  lock(signal?: AbortSignal): Promise<void> {
    if (this.resources > 0) {
      this.resources--
      return Promise.resolve()
    }

    return new Promise((resolve, reject) => {
      signal?.throwIfAborted()

      const acquire = () => {
        signal?.removeEventListener('abort', abort)
        resolve()
      }
      const abort = () => {
        this.queue.delete(acquire)
        reject(signal?.reason)
      }

      this.queue.add(acquire)
      signal?.addEventListener('abort', abort, { once: true })
    })
  }

  release(): void {
    window.setTimeout(() => {
      const nextJob = this.queue.values().next().value
      if (nextJob) {
        this.queue.delete(nextJob)
        nextJob()
      } else {
        this.resources++
      }
    }, this.window)
  }
}

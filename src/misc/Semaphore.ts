export class Semaphore {
  private queue = new Set<() => void>()

  constructor(private resources: number, private readonly window: number) {}

  async lock(signal?: AbortSignal): Promise<() => void> {
    signal?.throwIfAborted()

    if (this.resources > 0) {
      this.resources--
    } else {
      await new Promise<void>((resolve, reject) => {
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

    let released = false

    return () => {
      if (!released) {
        released = true
        this.release()
      }
    }
  }

  private release(): void {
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

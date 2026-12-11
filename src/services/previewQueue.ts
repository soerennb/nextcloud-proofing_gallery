type PreviewJob = {
	controller: AbortController
	source: string
	priority: boolean
	rateLimitRetries: number
	resolve: (value: string) => void
	reject: (reason: unknown) => void
	abort: () => void
}

type PreviewFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

/** A rate-limited preview is retried twice, after the server's Retry-After (at most 30 s). */
const RATE_LIMIT_RETRIES = 2
const MAXIMUM_RETRY_DELAY_MS = 30_000

class RetryLater extends Error {

	public constructor(public readonly delayMs: number) {
		super('Preview request was rate limited')
	}

}

function retryDelay(response: Response): number {
	const seconds = Number(response.headers.get('Retry-After'))
	return Math.min(MAXIMUM_RETRY_DELAY_MS, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 10_000)
}

export class PreviewQueue {

	private readonly priorityJobs: PreviewJob[] = []
	private readonly normalJobs: PreviewJob[] = []
	private active = 0
	private consecutivePriorityJobs = 0
	private readonly maximumConcurrency: () => number
	private readonly request: PreviewFetch
	private readonly createObjectUrl: (blob: Blob) => string
	private readonly revokeObjectUrl: (url: string) => void

	public constructor(
		maximumConcurrency: () => number,
		request: PreviewFetch = fetch,
		createObjectUrl: (blob: Blob) => string = URL.createObjectURL,
		revokeObjectUrl: (url: string) => void = URL.revokeObjectURL,
	) {
		this.maximumConcurrency = maximumConcurrency
		this.request = request
		this.createObjectUrl = createObjectUrl
		this.revokeObjectUrl = revokeObjectUrl
	}

	public enqueue(source: string, controller: AbortController, priority = false): Promise<string> {
		return new Promise((resolve, reject) => {
			const job: PreviewJob = {
				controller,
				source,
				priority,
				rateLimitRetries: 0,
				resolve,
				reject,
				abort: () => this.cancel(job),
			}
			if (controller.signal.aborted) return reject(this.abortError())
			controller.signal.addEventListener('abort', job.abort, { once: true })
			const queue = priority ? this.priorityJobs : this.normalJobs
			queue.push(job)
			this.drain()
		})
	}

	private cancel(job: PreviewJob): void {
		const queue = this.priorityJobs.includes(job) ? this.priorityJobs : this.normalJobs
		const index = queue.indexOf(job)
		if (index < 0) return
		queue.splice(index, 1)
		job.reject(this.abortError())
	}

	private drain(): void {
		while (this.active < this.maximumConcurrency()) {
			const job = this.nextJob()
			if (!job) return
			job.controller.signal.removeEventListener('abort', job.abort)
			if (job.controller.signal.aborted) {
				job.reject(this.abortError())
				continue
			}
			this.active++
			this.request(job.source, { credentials: 'same-origin', signal: job.controller.signal })
				.then(response => {
					if (response.status === 429 && job.rateLimitRetries < RATE_LIMIT_RETRIES) throw new RetryLater(retryDelay(response))
					if (!response.ok) throw new Error(`Preview failed with ${response.status}`)
					return response.blob()
				})
				.then(blob => {
					if (job.controller.signal.aborted) throw this.abortError()
					const objectUrl = this.createObjectUrl(blob)
					if (job.controller.signal.aborted) {
						this.revokeObjectUrl(objectUrl)
						throw this.abortError()
					}
					job.resolve(objectUrl)
				})
				.catch(error => {
					if (error instanceof RetryLater) this.retryLater(job, error.delayMs)
					else job.reject(error)
				})
				.finally(() => {
					this.active--
					this.drain()
				})
		}
	}

	/**
	 * Waits outside the concurrency slots, then queues the job again unless it was aborted.
	 *
	 * @param job The rate-limited preview request.
	 * @param delayMs How long to wait before queueing it again.
	 */
	private retryLater(job: PreviewJob, delayMs: number): void {
		job.rateLimitRetries++
		const abort = () => {
			clearTimeout(timer)
			job.reject(this.abortError())
		}
		const timer = setTimeout(() => {
			job.controller.signal.removeEventListener('abort', abort)
			if (job.controller.signal.aborted) return job.reject(this.abortError())
			job.controller.signal.addEventListener('abort', job.abort, { once: true })
			;(job.priority ? this.priorityJobs : this.normalJobs).push(job)
			this.drain()
		}, delayMs)
		job.controller.signal.addEventListener('abort', abort, { once: true })
	}

	private nextJob(): PreviewJob | undefined {
		if (this.priorityJobs.length > 0 && (this.normalJobs.length === 0 || this.consecutivePriorityJobs < 3)) {
			this.consecutivePriorityJobs++
			return this.priorityJobs.shift()
		}
		const job = this.normalJobs.shift()
		if (job) this.consecutivePriorityJobs = 0
		return job ?? this.priorityJobs.shift()
	}

	private abortError(): DOMException {
		return new DOMException('Preview request was aborted', 'AbortError')
	}

}

const queue = new PreviewQueue(() => window.matchMedia('(max-width: 700px)').matches ? 4 : 6)

export function queuedPreview(source: string, controller: AbortController, priority: boolean): Promise<string> {
	return queue.enqueue(source, controller, priority)
}

type HubPayload = {event: string; [key: string]: unknown}
type HubCallback = (input: {payload: HubPayload}) => void

const listeners = new Map<string, Set<HubCallback>>()

export const Hub = {
  listen(channel: string, callback: HubCallback): () => void {
    if (!listeners.has(channel)) {
      listeners.set(channel, new Set())
    }

    listeners.get(channel)!.add(callback)

    return () => {
      listeners.get(channel)?.delete(callback)
    }
  },
  dispatch(channel: string, payload: HubPayload): void {
    const channelListeners = listeners.get(channel)
    if (!channelListeners) return

    for (const callback of channelListeners) {
      callback({payload})
    }
  },
}

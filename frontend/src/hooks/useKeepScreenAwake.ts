import { useEffect } from 'react'
import silentVideo from '../assets/keep-awake.mp4'

/** Keeps the device's display from dimming or sleeping while `on` (the
 * Sheet Viewer, with User Settings' "Keep the screen awake").
 *
 * Over HTTPS (or on the same computer) it takes a Screen Wake Lock, again
 * each time the page comes back into view (the browser lets one go when the
 * page is hidden). The Wake Lock API only exists in a secure context, so
 * over plain HTTP — the usual way Sonneck is reached on a home network — it
 * plays a tiny silent video on a loop instead, out of sight, which keeps
 * phones and tablets awake. Browsers may refuse to start that video until
 * the page is touched, so it tries again on every tap or key press until it
 * plays. */
export function useKeepScreenAwake(on: boolean) {
  useEffect(() => {
    if (!on) return
    if (window.isSecureContext) {
      if (!('wakeLock' in navigator)) return
      let lock: WakeLockSentinel | null = null
      let pending = false
      let stopped = false
      const take = () => {
        if (document.visibilityState !== 'visible' || lock || pending) return
        pending = true
        navigator.wakeLock
          .request('screen')
          .then((l) => {
            if (stopped) {
              void l.release()
              return
            }
            lock = l
            l.addEventListener('release', () => {
              lock = null
            })
          })
          .catch(() => {})
          .finally(() => {
            pending = false
          })
      }
      take()
      document.addEventListener('visibilitychange', take)
      return () => {
        stopped = true
        document.removeEventListener('visibilitychange', take)
        void lock?.release()
      }
    }
    const video = document.createElement('video')
    video.muted = true
    video.loop = true
    video.playsInline = true
    video.setAttribute('playsinline', '')
    video.setAttribute('aria-hidden', 'true')
    video.src = silentVideo
    Object.assign(video.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
    })
    document.body.appendChild(video)
    const play = () => {
      if (document.visibilityState === 'visible' && video.paused) void video.play().catch(() => {})
    }
    play()
    document.addEventListener('pointerdown', play, true)
    document.addEventListener('keydown', play, true)
    document.addEventListener('visibilitychange', play)
    return () => {
      document.removeEventListener('pointerdown', play, true)
      document.removeEventListener('keydown', play, true)
      document.removeEventListener('visibilitychange', play)
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
  }, [on])
}

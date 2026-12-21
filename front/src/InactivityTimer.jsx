import { useLayoutEffect, useRef } from 'react'
import { getInactivityDelay } from './inactivityPolicy.js'

export const WARNING_MESSAGE = '@'
export const WITHDRAWAL_MESSAGE = '#'

/**
 * Schedule a warning and withdrawal after a completed reply. Draft edits restart the cycle.
 * @param {object} options Chat state and timer callback.
 * @param {boolean} options.enabled True after the first send if the timer is enabled.
 * @param {(message: string) => void} options.onTimeout Sends a timer event.
 * @returns {{resetTimeoutCount: () => void}} Cancels the current deadline.
 */
function useInactivityTimer({ messages, draft, mood, onTimeout, enabled, ended = false }) {
    const hasWarned = useRef(false)
    const timerRef = useRef(null)
    const activityVersion = useRef(0)
    const onTimeoutRef = useRef(onTimeout)

    useLayoutEffect(() => {
        onTimeoutRef.current = onTimeout
    })

    function resetTimeoutCount() {
        activityVersion.current += 1
        hasWarned.current = false
        if (timerRef.current !== null) {
            clearTimeout(timerRef.current)
            timerRef.current = null
        }
    }

    useLayoutEffect(() => {
        if (!enabled) {
            hasWarned.current = false
            return
        }
        if (ended || messages.length === 0) return

        const lastMessage = [...messages].reverse().find(message => message.author !== 'system')
        if (!lastMessage || lastMessage.author !== 'bot' || lastMessage.text === 'Steve is thinking...') return

        const delay = getInactivityDelay(mood, hasWarned.current)
        const version = activityVersion.current
        const deadline = Date.now() + delay
        let fired = false

        function checkDeadline() {
            if (fired || version !== activityVersion.current) return
            const remaining = deadline - Date.now()
            if (remaining > 0) {
                timerRef.current = setTimeout(checkDeadline, remaining)
                return
            }

            fired = true
            const message = hasWarned.current ? WITHDRAWAL_MESSAGE : WARNING_MESSAGE
            hasWarned.current = true
            onTimeoutRef.current(message)
        }

        function checkOnReturn() {
            if (document.visibilityState === 'visible' && Date.now() >= deadline) checkDeadline()
        }

        timerRef.current = setTimeout(checkDeadline, delay)
        document.addEventListener('visibilitychange', checkOnReturn)

        return () => {
            if (timerRef.current !== null) clearTimeout(timerRef.current)
            timerRef.current = null
            document.removeEventListener('visibilitychange', checkOnReturn)
        }
    }, [messages, draft, mood, enabled, ended])

    return { resetTimeoutCount }
}

export default useInactivityTimer

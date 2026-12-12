import { useEffect, useRef } from 'react'

// Message sent to the backend when the user goes quiet, Steve's reply depends on his mood
export const INACTIVITY_MESSAGE = '@'

// How many nudges Steve sends in a row before he stops waiting
const MAX_TIMEOUTS = 2

// Text of the temporary bot message shown while waiting for a reply
const THINKING_TEXT = 'Steve is thinking...'

/**
 * Calls onTimeout after timeoutMs of silence following one of Steve's replies,
 * up to MAX_TIMEOUTS times in a row. The countdown restarts whenever the
 * messages change or the user types in the input box.
 */
function useInactivityTimer({ messages, draft, onTimeout, timeoutMs = 60000 }) {
    const timeoutCountRef = useRef(0)

    // Keep the latest callback without restarting the countdown on every render
    const onTimeoutRef = useRef(onTimeout)
    useEffect(() => {
        onTimeoutRef.current = onTimeout
    })

    // Called when the user sends a real message, so Steve can nudge them again later
    function resetTimeoutCount() {
        timeoutCountRef.current = 0
    }

    useEffect(() => {
        if (messages.length === 0) return

        const lastMessage = messages[messages.length - 1]
        if (lastMessage.author !== 'bot' || lastMessage.text === THINKING_TEXT) return

        if (timeoutCountRef.current >= MAX_TIMEOUTS) return

        const timer = setTimeout(() => {
            // Counted when the nudge is sent, so a failed request cannot repeat forever
            timeoutCountRef.current += 1
            onTimeoutRef.current()
        }, timeoutMs)

        return () => clearTimeout(timer)
    }, [messages, draft, timeoutMs])

    return { resetTimeoutCount }
}

export default useInactivityTimer

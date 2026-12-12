import { useEffect, useRef } from 'react'

// Message sent to the backend when the user goes quiet. The backend decides from
// Steve's mood whether he warns the user or leaves the conversation.
export const INACTIVITY_MESSAGE = '@'

// Agreed wait before Steve reacts to silence
const INACTIVITY_TIMEOUT_MS = 60000

// Safety limit on nudges in a row, e.g. if the server keeps failing.
// Each nudge lowers the mood by 10 and Steve always leaves at 10 or below
// (after the first warning), so he leaves well before this from any mood.
const MAX_TIMEOUTS = 10

// Text of the temporary bot message shown while waiting for a reply
const THINKING_TEXT = 'Steve is thinking...'

/**
 * Calls onTimeout after timeoutMs of silence following one of Steve's replies,
 * so Steve keeps nudging until the user writes or he leaves (at most MAX_TIMEOUTS times in a row).
 * The countdown restarts whenever the messages change or the user types in the input box.
 * Does nothing while ended, e.g. when Steve has left or the server is offline.
 */
function useInactivityTimer({ messages, draft, onTimeout, ended = false, timeoutMs = INACTIVITY_TIMEOUT_MS }) {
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
        if (ended || messages.length === 0) return

        // Presence notices do not count as a reply in the conversation.
        const lastMessage = [...messages].reverse().find(message => message.author !== 'system')
        if (!lastMessage || lastMessage.author !== 'bot' || lastMessage.text === THINKING_TEXT) return

        if (timeoutCountRef.current >= MAX_TIMEOUTS) return

        const timer = setTimeout(() => {
            // Counted when the nudge is sent, so a failed request cannot repeat forever
            timeoutCountRef.current += 1
            onTimeoutRef.current()
        }, timeoutMs)

        return () => clearTimeout(timer)
    }, [messages, draft, ended, timeoutMs])

    return { resetTimeoutCount }
}

export default useInactivityTimer

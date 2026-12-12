import { useEffect, useRef } from 'react'

function InactivityTimer({ messages, draft, onTimeout, ended = false, timeoutMs = 60000 }) {
    const timeoutCountRef = useRef(0)

    // Resets the missed-response counter whenever the user sends a real message
    function resetTimeoutCount() {
        timeoutCountRef.current = 0
    }

    // Increments the missed-response counter only when an automatic request succeeds
    function incrementTimeoutCount() {
        timeoutCountRef.current += 1
    }

    // Send '@' on first 60s timeout and '#' on second 60s timeout
    // Resets whenever messages update or the user types in the input box
    useEffect(() => {
        if (ended || messages.length === 0) return

        // Presence notices do not count as a reply in the conversation.
        const lastMessage = [...messages].reverse().find(message => message.author !== 'system')
        if (!lastMessage || lastMessage.author !== 'bot' || lastMessage.text === 'Steve is thinking...') {
            return
        }

        if (timeoutCountRef.current >= 2) return

        const timer = setTimeout(() => {
            const nextTimeoutCount = timeoutCountRef.current + 1
            const timeoutSymbol = nextTimeoutCount === 1 ? '@' : '#'
            onTimeout(timeoutSymbol)
        }, timeoutMs)

        return () => clearTimeout(timer)
    }, [messages, draft, onTimeout, ended, timeoutMs])

    return {
        resetTimeoutCount,
        incrementTimeoutCount
    }
}

export default InactivityTimer

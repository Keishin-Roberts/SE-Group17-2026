import { useState } from 'react'

/**
 * Create a new ID on page load or when the user starts over.
 * @returns {{sessionId: string, startNewSession: () => string}} Current ID and replacement action.
 */
function ChatSession() {
    // Each page load starts a new session shared by the chat and mood controls.
    const [sessionId, setSessionId] = useState(() => crypto.randomUUID())

    function startNewSession() {
        const newId = crypto.randomUUID()
        setSessionId(newId)
        return newId
    }

    return {
        sessionId,
        startNewSession
    }
}

export default ChatSession

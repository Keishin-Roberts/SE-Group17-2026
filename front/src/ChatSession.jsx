import { useState } from 'react'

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

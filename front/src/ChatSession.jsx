import { useState } from 'react'

const SESSION_STORAGE_KEY = 'chatSessionId'

function getOrCreateSessionId() {
    const existingId = sessionStorage.getItem(SESSION_STORAGE_KEY)
    if (existingId) return existingId

    const newId = crypto.randomUUID()
    sessionStorage.setItem(SESSION_STORAGE_KEY, newId)
    return newId
}

function ChatSession() {
    const [sessionId] = useState(getOrCreateSessionId)

    // Helper if you ever want to start a brand-new session manually
    function resetSession() {
        const newId = crypto.randomUUID()
        sessionStorage.setItem(SESSION_STORAGE_KEY, newId)
        return newId
    }

    return {
        sessionId,
        resetSession
    }
}

export default ChatSession

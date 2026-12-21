import { useEffect, useRef, useState } from 'react'
import ChatBox from './ChatBox.jsx'
import MoodStatus from './MoodStatus.jsx'
import { getMoodLevel } from './moodLevel.js'
import Accessibility from './Accessibility.jsx'
import ChatSession from './ChatSession.jsx'

// Web addresses of all the faces of Steve Jobs, used to load them early.
const faceUrls = import.meta.glob('./assets/steve_jobs_*.svg', {
    eager: true,
    query: '?url',
    import: 'default'
})

// Accept only valid mood values returned by the server.
function isValidMood(value) {
    return Number.isFinite(value) && value >= 0 && value <= 100
}

/**
 * Keep the active chat, server status and portrait in sync.
 * @returns {import("react").ReactElement} The chat and its controls.
 */
function App() {
    const [mood, setMood] = useState(50)
    const [isOnline, setIsOnline] = useState(false)
    const [isResetting, setIsResetting] = useState(false)
    const [resetError, setResetError] = useState('')
    const [sessionEnded, setSessionEnded] = useState(false)
    const [focusComposerOnMount, setFocusComposerOnMount] = useState(false)
    const [inactivityEnabled, setInactivityEnabled] = useState(
        () => localStorage.getItem('inactivityTimer') !== 'false'
    )
    // Prevent an older background check overwriting a newer chat update.
    const moodVersion = useRef(0)
    const { sessionId, startNewSession } = ChatSession()
    const currentSession = useRef(sessionId)
    const pendingWithdrawal = useRef(null)

    useEffect(() => {
        localStorage.setItem('inactivityTimer', String(inactivityEnabled))
    }, [inactivityEnabled])

    // Load every face once, so the picture does not flash when the mood changes.
    useEffect(() => {
        Object.values(faceUrls).forEach(url => {
            new Image().src = url
        })
    }, [])

    // An ended session or an offline server both show Steve as absent.
    useEffect(() => {
        document.body.dataset.mood = getMoodLevel(mood).name
        document.body.dataset.presence = isOnline && !sessionEnded ? 'present' : 'absent'
    }, [mood, isOnline, sessionEnded])

    /**
     * Apply a score only if it belongs to the active session.
     * @param {number} value Server score from 0 to 100.
     * @param {string} [sourceSession] Session that sent the request.
     */
    function handleMoodChange(value, sourceSession = sessionId) {
        if (sourceSession !== currentSession.current || !isValidMood(value)) return

        moodVersion.current += 1
        setMood(value)
        setIsOnline(true)
    }

    function handleSessionEnded(sourceSession) {
        if (sourceSession === currentSession.current) setSessionEnded(true)
    }

    function handleWithdrawalPending(sourceSession, pending) {
        if (sourceSession === currentSession.current) {
            pendingWithdrawal.current = pending ? sourceSession : null
        }
    }

    /**
     * Replace the ended session and focus the new message field.
     */
    function handleStartNewSession() {
        if (!isOnline || !sessionEnded) return

        const newId = startNewSession()
        currentSession.current = newId
        pendingWithdrawal.current = null
        moodVersion.current += 1
        setMood(50)
        setSessionEnded(false)
        setFocusComposerOnMount(true)
        setResetError('')
        setIsResetting(false)
    }

    /**
     * Reset the score without replacing the session or clearing the draft.
     * @returns {Promise<void>} Resolves after updating the score or showing an error.
     */
    async function handleMoodReset() {
        if (!isOnline || isResetting || sessionEnded) return

        setIsResetting(true)
        setResetError('')

        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 3000)

        try {
            const response = await fetch('/api/mood/reset', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId }),
                signal: controller.signal
            })

            if (response.status === 409) {
                handleSessionEnded(sessionId)
                throw new Error('Session ended')
            }
            if (!response.ok) {
                throw new Error('Mood reset failed')
            }

            const data = await response.json()

            if (data.mood !== 50) {
                throw new Error('Unexpected reset response')
            }

            // Update the badge using the confirmed server value.
            handleMoodChange(data.mood, sessionId)
        } catch {
            if (sessionId === currentSession.current) {
                setResetError('Could not reset mood. Please try again.')
            }
        } finally {
            clearTimeout(timeout)
            if (sessionId === currentSession.current) setIsResetting(false)
        }
    }

    useEffect(() => {
        let active = true
        let controller = null

        /**
         * Poll once at a time. Ignore stale scores if a chat reply arrived first.
         */
        async function checkStatus() {
            // Do not start another check while one is already running.
            if (controller !== null) return

            const request = new AbortController()
            controller = request

            const versionAtStart = moodVersion.current
            const timeout = setTimeout(() => request.abort(), 3000)

            try {
                const response = await fetch(`/api/mood?sessionId=${encodeURIComponent(sessionId)}`, {
                    signal: request.signal,
                    cache: 'no-store'
                })

                if (!response.ok) {
                    throw new Error('Status request failed')
                }

                const data = await response.json()

                if (!isValidMood(data.mood) || typeof data.ended !== 'boolean') {
                    throw new Error('Invalid mood response')
                }

                if (active && sessionId === currentSession.current) {
                    // Let the pending final reply appear before the left notice.
                    if (data.ended && pendingWithdrawal.current !== sessionId) setSessionEnded(true)
                    if (versionAtStart === moodVersion.current) {
                        setMood(data.mood)
                        setIsOnline(true)
                    }
                }
            } catch {
                if (active && sessionId === currentSession.current && versionAtStart === moodVersion.current) {
                    setIsOnline(false)
                }
            } finally {
                clearTimeout(timeout)
                controller = null
            }
        }

        checkStatus()
        const interval = setInterval(checkStatus, 5000)

        // Stop checking and cancel an unfinished request when unmounted.
        return () => {
            active = false
            clearInterval(interval)

            if (controller !== null) {
                controller.abort()
            }
        }
    }, [sessionId])

    return (
        <>
            <Accessibility
                inactivityEnabled={inactivityEnabled}
                onInactivityChange={setInactivityEnabled}
            />
            <MoodStatus
                mood={mood}
                isOnline={isOnline}
                onReset={handleMoodReset}
                isResetting={isResetting}
                sessionEnded={sessionEnded}
                resetError={resetError}
            />
            <ChatBox
                key={sessionId}
                sessionId={sessionId}
                focusComposerOnMount={focusComposerOnMount}
                ended={sessionEnded}
                isOnline={isOnline}
                mood={mood}
                inactivityEnabled={inactivityEnabled}
                onSessionEnded={handleSessionEnded}
                onWithdrawalPending={handleWithdrawalPending}
                onStartNewSession={handleStartNewSession}
                onMoodChange={handleMoodChange}
            />
        </>
    )
}

export default App

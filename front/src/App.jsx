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

function App() {
    const [mood, setMood] = useState(50)
    const [isOnline, setIsOnline] = useState(false)
    const [isResetting, setIsResetting] = useState(false)
    const [resetError, setResetError] = useState('')
    // True once Steve has left the chat because his mood got too low
    const [withdrawn, setWithdrawn] = useState(false)
    // Prevent an older background check overwriting a newer chat update.
    const moodVersion = useRef(0)
    const { sessionId } = ChatSession()

    // Load every face once, so the picture does not flash when the mood changes.
    useEffect(() => {
        Object.values(faceUrls).forEach(url => {
            new Image().src = url
        })
    }, [])

    // Show the face that matches the mood. index.css picks the picture from data-mood.
    // When the server is offline, Steve looks calm.
    useEffect(() => {
        document.body.dataset.mood = isOnline ? getMoodLevel(mood).name : 'calm'
    }, [mood, isOnline])

    function handleMoodChange(value, hasWithdrawn = false) {
        if (!isValidMood(value)) return

        moodVersion.current += 1
        setMood(value)
        setWithdrawn(hasWithdrawn === true)
        setIsOnline(true)
    }

    // Resets Steve's mood (and brings him back) on the server.
    // Returns true when it worked, so the chat can also clear its messages.
    async function handleMoodReset() {
        if (isResetting) return false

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

            if (!response.ok) {
                throw new Error('Mood reset failed')
            }

            const data = await response.json()

            if (data.mood !== 50) {
                throw new Error('Unexpected reset response')
            }

            // Update the badge using the confirmed server value, Steve is back in the chat.
            handleMoodChange(data.mood, false)
            return true
        } catch {
            setResetError('Could not reset mood. Please try again.')
            return false
        } finally {
            clearTimeout(timeout)
            setIsResetting(false)
        }
    }

    useEffect(() => {
        let active = true
        let controller = null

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

                if (!isValidMood(data.mood)) {
                    throw new Error('Invalid mood response')
                }

                if (active && versionAtStart === moodVersion.current) {
                    setMood(data.mood)
                    setWithdrawn(data.withdrawn === true)
                    setIsOnline(true)
                }
            } catch {
                if (active && versionAtStart === moodVersion.current) {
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
            <Accessibility />
            <MoodStatus
                mood={mood}
                isOnline={isOnline}
                onReset={handleMoodReset}
                isResetting={isResetting}
                resetError={resetError}
            />
            <ChatBox
                onMoodChange={handleMoodChange}
                withdrawn={withdrawn}
                onRestart={handleMoodReset}
                isRestarting={isResetting}
            />
        </>
    )
}

export default App

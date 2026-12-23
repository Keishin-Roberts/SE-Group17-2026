import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MessageList from './MessageList.jsx'
import ChatForm from './ChatForm.jsx'
import useInactivityTimer, { WARNING_MESSAGE, WITHDRAWAL_MESSAGE } from './InactivityTimer.jsx'

const CHAT_REQUEST_TIMEOUT_MS = 10000
const MAX_MESSAGE_LENGTH = 150

/**
 * Manage one transcript, draft, delivery status and inactivity cycle.
 * @param {object} props Session state and callbacks supplied by App.
 * @param {string} props.sessionId Identifies this chat on the server.
 * @param {boolean} props.inactivityEnabled Start timing after the first exchange.
 * @param {number} props.mood Current score used to choose the idle delay.
 */
function ChatBox(props) {
    const [draft, setDraft] = useState('')
    const [inputError, setInputError] = useState('')
    const [hasSentMessage, setHasSentMessage] = useState(false)
    // Wait for a confirmed connection before Steve joins the conversation.
    const [messages, setMessages] = useState([])
    const [announcement, setAnnouncement] = useState(null)
    const renderedAnnouncement = useRef(null)
    const historyRef = useRef(null)
    const wasAvailable = useRef(false)
    const hasGreeted = useRef(false)
    const activityVersion = useRef(0)

    const { sessionId } = props

    useLayoutEffect(() => {
        renderedAnnouncement.current = announcement
    }, [announcement])

    function announce(id, text) {
        const lastRendered = renderedAnnouncement.current
        // Preserve all replies if React batches multiple completions into a single render.
        setAnnouncement(pending => ({
            id,
            text: pending && pending !== lastRendered ? `${pending.text} ${text}` : text
        }))
    }

    // Changing the preference also invalidates a warning already awaiting a reply.
    useLayoutEffect(() => {
        activityVersion.current += 1
    }, [props.inactivityEnabled])

    // Let the user set their preference before their first message starts the clock.
    const { resetTimeoutCount } = useInactivityTimer({
        messages,
        draft,
        mood: props.mood,
        enabled: props.inactivityEnabled && hasSentMessage,
        ended: props.ended || !props.isOnline,
        onTimeout: (message) => handleSubmit(null, 'timer', message)
    })

    function handleDraftChange(value) {
        setInputError('')
        activityVersion.current += 1
        resetTimeoutCount()
        setDraft(value)
    }

    // Announce presence changes once, not on every status poll.
    useEffect(() => {
        const isAvailable = props.isOnline && !props.ended
        if (!wasAvailable.current && isAvailable) {
            const notice = {
                id: crypto.randomUUID(),
                author: 'system',
                text: 'Steve Jobs joined'
            }
            const greeting = hasGreeted.current ? null : {
                id: crypto.randomUUID(),
                author: 'bot',
                text: "I'm Steve. Ask me about the Macintosh, Apple or design.",
                sentAt: new Date().toISOString()
            }
            hasGreeted.current = true
            const arrivals = greeting ? [notice, greeting] : [notice]
            setMessages(previous => [...previous, ...arrivals])
            if (greeting) announce(greeting.id, `Steve: ${greeting.text}`)
        } else if (wasAvailable.current && !isAvailable) {
            const notice = {
                id: crypto.randomUUID(),
                author: 'system',
                text: 'Steve Jobs left'
            }
            setMessages(previous => [...previous, notice])
        }
        wasAvailable.current = isAvailable
    }, [props.isOnline, props.ended])

    // keep newest messages visible when the conversation updates
    useLayoutEffect(() => {
        const history = historyRef.current
        history.scrollTop = history.scrollHeight
    }, [messages])

    /**
     * Send a user message or a hidden timer event and replace its pending reply.
     * @param {import("react").FormEvent|null} event Form submission or null for a timer.
     * @param {"user"|"timer"} [sender] Source of the request.
     * @param {string} [timerMessage] Warning or withdrawal marker.
     * @returns {Promise<void>} Resolves when the submission is handled.
     */
    async function handleSubmit(event, sender = 'user', timerMessage = '') {
    if (event) event.preventDefault()
    if (props.ended || !props.isOnline) return

    const isTimer = sender === 'timer'
    const text = isTimer ? timerMessage : draft.trim()
    if (text === '') return
    if (Array.from(text).length > MAX_MESSAGE_LENGTH) {
        setInputError(`Messages can contain up to ${MAX_MESSAGE_LENGTH} characters.`)
        return
    }

    // The two standalone timer messages are reserved. Punctuation within a question is allowed.
    if (!isTimer && (text === WARNING_MESSAGE || text === WITHDRAWAL_MESSAGE)) {
        setInputError('That symbol is reserved for chat controls. Enter a question or message.')
        return
    }

    // A real message means the user is back, so Steve may nudge them again later
    if (!isTimer) {
        activityVersion.current += 1
        resetTimeoutCount()
        setHasSentMessage(true)
    }
    const activityAtStart = activityVersion.current
    // Steve can leave after a withdrawal event or a user message (two insults in a row).
    // Hold the left notice until his final reply is shown.
    const canEndSession = !isTimer || text === WITHDRAWAL_MESSAGE
    if (canEndSession) props.onWithdrawalPending(sessionId, true)

    // Store the send time once, when this message is created.
    const newMessage = isTimer ? null : {
        id: crypto.randomUUID(),
        author: 'user',
        text: text,
        sentAt: new Date().toISOString(),
        deliveryStatus: 'sending'
    }

    const thinkingMessage = {
        id: crypto.randomUUID(),
        author: 'bot',
        text: 'Steve is thinking...',
        isThinking: true
    }

    setMessages(previous => [
        ...previous,
        ...(newMessage ? [newMessage] : []),
        thinkingMessage
    ])
    if (!isTimer) setDraft('')

    // Keep the existing minimum two-second wait for Steve's reply.
    const replyDelay = isTimer ? Promise.resolve() : new Promise(resolve => {
        setTimeout(resolve, 2000)
    })

    let replyText
    let replyFailed = false
    let sessionEndsWithReply = false

    // Bound each request separately, including the time spent reading the reply.
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), CHAT_REQUEST_TIMEOUT_MS)

    try {
        // Start the request immediately, but keep grey ticks briefly visible.
        const [response] = await Promise.all([
            fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text, sessionId }),
                signal: controller.signal
            }),
            new Promise(resolve => setTimeout(resolve, 200))
        ])

        if (response.status === 409) {
            props.onSessionEnded(sessionId)
            throw new Error('Session ended')
        }
        if (!response.ok) {
            throw new Error('Chat request failed')
        }

        const data = await response.json()

        if (typeof data.reply !== 'string') {
            throw new Error('Invalid chat response')
        }

        // Ignore a warning that arrived after the user resumed typing or sent a message.
        if (isTimer && text === WARNING_MESSAGE && activityAtStart !== activityVersion.current) {
            setMessages(previous => previous.filter(message => message.id !== thinkingMessage.id))
            return
        }

        // Update the badge immediately using the server's mood.
        props.onMoodChange(data.mood, sessionId)
        // Update only the user message belonging to this request.
        if (newMessage) {
            setMessages(previous => previous.map(message =>
                message.id === newMessage.id
                    ? { ...message, deliveryStatus: 'read' }
                    : message
            ))
        }

        // Give user messages time to show blue ticks; timer replies need no tick delay.
        if (newMessage) await new Promise(resolve => setTimeout(resolve, 200))

        // Show Steve's optional follow-up in the same message bubble.
        replyText = typeof data.followUp === 'string' && data.followUp.trim()
            ? data.reply + ' ' + data.followUp
            : data.reply
        // Steve's final reply when he leaves, the input closes after it is shown.
        sessionEndsWithReply = data.ended === true
        // Another reply finishing first may have released the hold.
        if (sessionEndsWithReply) props.onWithdrawalPending(sessionId, true)
    } catch (error) {
        if (isTimer) {
            resetTimeoutCount()
            if (text === WARNING_MESSAGE && activityAtStart !== activityVersion.current) {
                setMessages(previous => previous.filter(message => message.id !== thinkingMessage.id))
                return
            }
        }
        replyFailed = true
        if (controller.signal.aborted) {
            replyText = 'The server took too long to reply. Please try again.'
        } else {
            replyText = error.message === 'Session ended'
                ? 'This session has ended.'
                : 'Could not get a reply. Please try again.'
        }
    } finally {
        clearTimeout(timeout)
    }

    await replyDelay

    const replyMessage = {
        id: crypto.randomUUID(),
        author: 'bot',
        text: replyText,
        sentAt: new Date().toISOString()
    }

    // Replace this request's temporary thinking message.
    setMessages(previous => previous.map(message => {
        if (message.id === thinkingMessage.id) return replyMessage
        if (message.id === newMessage?.id && message.deliveryStatus === 'sending') {
            return { ...message, deliveryStatus: 'failed' }
        }
        return message
    }))
    announce(replyMessage.id, replyFailed ? replyText : `Steve: ${replyText}`)
    if (sessionEndsWithReply) props.onSessionEnded(sessionId)
    if (canEndSession) props.onWithdrawalPending(sessionId, false)
}
    
    return (
        <section className="container" aria-labelledby="chat-heading">
            <header className="chat-header">
                <div>
                    <h1 id="chat-heading">Chat with Steve Jobs</h1>
                    <p className="chat-subtitle">A fictional conversation inspired by his life, work and ideas.</p>
                </div>
            </header>
            <div
                ref={historyRef}
                className="chat-history"
                role="log"
                aria-label="Conversation"
                aria-live="off"
            >
                <MessageList message={messages} isOnline={props.isOnline} />
            </div>
            <ChatForm
                draft={draft}
                setDraft={handleDraftChange}
                handleSubmit={handleSubmit}
                focusOnMount={props.focusComposerOnMount}
                disabled={props.ended || !props.isOnline}
                error={inputError}
            />
            {inputError && <p className="chat-input-error" id="chat-input-error" role="alert">{inputError}</p>}
            {/* Keep the live region mounted so only its message changes when a reply arrives. */}
            <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
                {announcement && <span key={announcement.id}>{announcement.text}</span>}
            </div>
            {props.ended && (
                <div className="session-ended" role="status">
                    <p>Steve Jobs has left. Start a new session to continue.</p>
                    {!props.isOnline && <p>Waiting for the server to reconnect.</p>}
                    <button
                        type="button"
                        onClick={props.onStartNewSession}
                        aria-disabled={!props.isOnline}
                        tabIndex={props.isOnline ? undefined : -1}
                    >
                        Start a new session
                    </button>
                </div>
            )}
        </section>
    )
}

export default ChatBox

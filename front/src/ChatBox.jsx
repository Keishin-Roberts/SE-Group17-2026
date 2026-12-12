import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MessageList from './MessageList.jsx'
import ChatForm from './ChatForm.jsx'
import useInactivityTimer, { INACTIVITY_MESSAGE } from './InactivityTimer.jsx'


function ChatBox(props) {
    const [draft, setDraft] = useState('')
    // Wait for a confirmed connection before Steve joins the conversation.
    const [messages, setMessages] = useState([])
    const historyRef = useRef(null)
    const wasAvailable = useRef(false)
    const hasGreeted = useRef(false)

    const { sessionId } = props

    // After a minute of silence Steve warns the user or leaves, the backend decides by his mood
    const { resetTimeoutCount } = useInactivityTimer({
        messages,
        draft,
        ended: props.ended || !props.isOnline,
        onTimeout: () => handleSubmit(null, 'timer')
    })

    // Announce presence changes once, not on every status poll.
    useEffect(() => {
        const isAvailable = props.isOnline && !props.ended
        if (!wasAvailable.current && isAvailable) {
            const notice = {
                id: crypto.randomUUID(),
                author: 'system',
                text: 'Steve Jobs joined'
            }
            const greeting = hasGreeted.current ? [] : [{
                id: crypto.randomUUID(),
                author: 'bot',
                text: "I'm Steve. Ask me about Apple, my life or my work.",
                sentAt: new Date().toISOString()
            }]
            hasGreeted.current = true
            setMessages(previous => [...previous, notice, ...greeting])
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

    async function handleSubmit(event, sender = 'user') {
    if (event) event.preventDefault()
    if (props.ended || !props.isOnline) return

    const isTimer = sender === 'timer'
    const invalidChars = ['@', '#', '$', '%', '^', '&', '*']

    const text = isTimer ? INACTIVITY_MESSAGE : draft.trim()
    if (text === '') return

    if (!isTimer && invalidChars.some(char => text.includes(char))) 
        return alert('Your message contains invalid characters. Please remove them and try again.')

    // A real message means the user is back, so Steve may nudge them again later
    if (!isTimer) resetTimeoutCount()

    // Store the send time once, when this message is created.
    const newMessage = isTimer ? null : {
        id: crypto.randomUUID(),
        author: 'user',
        text: text,
        sentAt: new Date().toISOString(),
        isRead: false
    }

    const thinkingMessage = {
        id: crypto.randomUUID(),
        author: 'bot',
        text: 'Steve is thinking...'
    }

    setMessages(previous => [
        ...previous,
        ...(newMessage ? [newMessage] : []),
        thinkingMessage
    ])
    if (!isTimer) setDraft('')

    // Keep the existing minimum two-second wait for Steve's reply.
    const replyDelay = new Promise(resolve => {
        setTimeout(resolve, 2000)
    })

    let replyText
    let sessionEndsWithReply = false

    try {
        // Start the request immediately, but keep grey ticks briefly visible.
        const [response] = await Promise.all([
            fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text, sessionId })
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

        // Update the badge immediately using the server's mood.
        props.onMoodChange(data.mood, sessionId)
        // Update only the user message belonging to this request.
        if (newMessage) {
            setMessages(previous => previous.map(message =>
                message.id === newMessage.id
                    ? { ...message, isRead: true }
                    : message
            ))
        }

        // Show blue ticks before displaying the reply, even on slow requests.
        await new Promise(resolve => setTimeout(resolve, 200))

        replyText = data.reply
        // Steve's final reply when he leaves, the input closes after it is shown.
        sessionEndsWithReply = data.ended === true
    } catch (error) {
        replyText = error.message === 'Session ended'
            ? 'This session has ended.'
            : 'Could not get a reply. Please try again.'
    }

    await replyDelay

    const replyMessage = {
        id: crypto.randomUUID(),
        author: 'bot',
        text: replyText,
        sentAt: new Date().toISOString()
    }

    // Replace this request's temporary thinking message.
    setMessages(previous => previous.map(message =>
        message.id === thinkingMessage.id ? replyMessage : message
    ))
    if (sessionEndsWithReply) props.onSessionEnded(sessionId)
}
    
    return (
        <main className="container">
            <header className="chat-header">
                <div>
                    <h1>Chat with Steve Jobs</h1>
                    <p className="chat-subtitle">A fictional conversation inspired by his life, work and ideas.</p>
                </div>
            </header>
            <div
                ref={historyRef}
                className="chat-history"
                role="log"
                aria-label="Conversation"
            >
                <MessageList message={messages} isOnline={props.isOnline} />
            </div>
            <ChatForm
            draft={draft}
            setDraft={setDraft}
            handleSubmit={handleSubmit}
            disabled={props.ended || !props.isOnline}
            />
            {props.ended && (
                <div className="session-ended" role="status">
                    <p>Steve Jobs has left. Start a new session to continue.</p>
                    {!props.isOnline && <p>Waiting for the server to reconnect.</p>}
                    <button type="button" onClick={props.onStartNewSession} disabled={!props.isOnline}>
                        Start a new session
                    </button>
                </div>
            )}
        </main>
    )
}

export default ChatBox

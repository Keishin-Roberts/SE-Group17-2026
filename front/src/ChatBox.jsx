import { useLayoutEffect, useRef, useState } from 'react'
import MessageList from './MessageList.jsx'
import ChatForm from './ChatForm.jsx'
import useInactivityTimer, { INACTIVITY_MESSAGE } from './InactivityTimer.jsx'
import ChatSession from './ChatSession.jsx'


function ChatBox(props) {
    const [draft, setDraft] = useState('')
    const [messages, setMessages] = useState([])
    const historyRef = useRef(null)

    const { sessionId } = ChatSession()

    // After a minute of silence Steve sends a nudge, the backend picks it by his mood
    const { resetTimeoutCount } = useInactivityTimer({
        messages,
        draft,
        disabled: props.withdrawn,
        onTimeout: () => handleSubmit(null, 'timer')
    })

    // keep newest messages visible when the conversation updates
    useLayoutEffect(() => {
        const history = historyRef.current
        history.scrollTop = history.scrollHeight
    }, [messages])

    // Starts a fresh conversation after Steve has left: his mood, topic and ideas
    // are reset on the server, then the messages and the typed text are cleared.
    async function handleRestart() {
        const restarted = await props.onRestart()
        if (!restarted) return

        setMessages([])
        setDraft('')
        resetTimeoutCount()
    }

    async function handleSubmit(event, sender = 'user') {
    if (event) event.preventDefault()

    const isTimer = sender === 'timer'

    // Steve has left the chat, nothing can be sent until his mood is reset
    if (props.withdrawn) return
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

        if (!response.ok) {
            throw new Error('Chat request failed')
        }

        const data = await response.json()

        if (typeof data.reply !== 'string') {
            throw new Error('Invalid chat response')
        }

        // Update the badge immediately using the server's mood.
        // "withdrawn" is true when Steve has just left the chat.
        props.onMoodChange(data.mood, data.withdrawn)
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
    } catch {
        replyText = 'Could not get a reply. Please try again.'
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
}
    
    return (
        <main className="container">
            <header className="chat-header">
                <div>
                    <h1>Chat with Steve Jobs</h1>
                    <p className="chat-subtitle">Explore his life, work and ideas.</p>
                </div>
            </header>
            <div
                ref={historyRef}
                className="chat-history"
                role="log"
                aria-label="Conversation"
            >
                <MessageList message={messages} />
            </div>
            {props.withdrawn ? (
                <div className="chat-form chat-restart">
                    <p className="chat-restart-text" role="status">
                        Steve has left the conversation.
                    </p>
                    <button
                        type="button"
                        onClick={handleRestart}
                        disabled={props.isRestarting}
                    >
                        {props.isRestarting ? 'Restarting...' : 'Restart conversation'}
                    </button>
                </div>
            ) : (
                <ChatForm
                draft={draft}
                setDraft={setDraft}
                handleSubmit={handleSubmit}
                />
            )}
        </main>
    )
}

export default ChatBox

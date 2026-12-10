import { useLayoutEffect, useRef, useState } from 'react'
import MessageList from './MessageList.jsx'
import ChatForm from './ChatForm.jsx'
import InactivityTimer from './InactivityTimer.jsx'


function ChatBox(props) {
    const [draft, setDraft] = useState('')
    // Start the new conversation with one message from Steve.
    const [messages, setMessages] = useState(() => [{
        id: crypto.randomUUID(),
        author: 'bot',
        text: "I'm Steve. Ask me about Apple, my life or my work.",
        sentAt: new Date().toISOString()
    }])
    const historyRef = useRef(null)

    const { sessionId } = props

    const { resetTimeoutCount, incrementTimeoutCount } = InactivityTimer({
        messages,
        draft,
        ended: props.ended,
        onTimeout: (symbol) => handleSubmit(null, 'timer', symbol)
    })

    // keep newest messages visible when the conversation updates
    useLayoutEffect(() => {
        const history = historyRef.current
        history.scrollTop = history.scrollHeight
    }, [messages])

    async function handleSubmit(event, sender = 'user', timerPayload = '@') {
    if (event) event.preventDefault()
    if (props.ended) return

    const isTimer = sender === 'timer'
    const invalidChars = ['@', '#', '$', '%', '^', '&', '*']

    const text = isTimer ? timerPayload : draft.trim()
    if (text === '') return

    if (!isTimer && invalidChars.some(char => text.includes(char))) 
        return alert('Your message contains invalid characters. Please remove them and try again.')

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

        // Update timeout tracking only after the request succeeds.
        if (isTimer) {
            incrementTimeoutCount()
        } else {
            resetTimeoutCount()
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
                <MessageList message={messages} />
            </div>
            <ChatForm
            draft={draft}
            setDraft={setDraft}
            handleSubmit={handleSubmit}
            disabled={props.ended}
            />
            {props.ended && (
                <div className="session-ended" role="status">
                    <p>Steve has ended this session.</p>
                    <button type="button" onClick={props.onStartNewSession}>
                        Start a new session
                    </button>
                </div>
            )}
        </main>
    )
}

export default ChatBox

// Convert a stored timestamp into local hours and minutes.
function formatTime(sentAt) {
    return new Date(sentAt).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit'
    })
}

function MessageReceipt({ status }) {
    if (status === 'failed') return <span>Send failed</span>

    const isRead = status === 'read'
    const label = isRead ? 'Read' : 'Sending'

    return (
        <span className={isRead ? 'message-ticks message-ticks-read' : 'message-ticks'}
            role="img" aria-label={label} title={label}>
            <svg viewBox="0 0 24 16" aria-hidden="true" focusable="false">
                {isRead
                    ? <path d="M2 8l4 4 9-9M10 10l2 2 9-9" />
                    : <path d="M5 8l4 4 9-9" />}
            </svg>
        </span>
    )
}

/**
 * Show notices, pending replies, timestamps and delivery receipts in order.
 * @param {{message: object[], isOnline: boolean}} props Transcript and connection state.
 */
function MessageList(props) {
    return (
        <>
            {props.message.length === 0 && (
                <p className="chat-empty">
                    {props.isOnline
                        ? 'Connecting to the conversation...'
                        : 'Steve Jobs is offline. Waiting for the server to connect.'}
                </p>
            )}

            {props.message.map(message => message.author === 'system' ? (
                <p className="system-message" key={message.id}>
                    {message.text}
                </p>
            ) : (
                <div
                    className={`message-row message-row-${message.author}`}
                    key={message.id}
                >
                    <p className={`bubble bubble-${message.author}`}>
                        <span className="bubble-author">
                            {message.author === 'user' ? 'You' : 'Steve'}
                        </span>

                        <span className="bubble-text">
                            {message.isThinking ? (
                                <>
                                    Steve is thinking
                                    <span className="thinking-dots" aria-hidden="true">
                                        <span>.</span><span>.</span><span>.</span>
                                    </span>
                                </>
                            ) : message.text}
                        </span>

                        {message.sentAt && (
                            <span className="bubble-meta">
                                <time dateTime={message.sentAt}>
                                    {formatTime(message.sentAt)}
                                </time>

                                {message.author === 'user' && (
                                    <MessageReceipt status={message.deliveryStatus} />
                                )}
                            </span>
                        )}
                    </p>
                </div>
            ))}
        </>
    )
}

export default MessageList

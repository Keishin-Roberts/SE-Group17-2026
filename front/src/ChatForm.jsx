/**
 * Render the controlled message field with its validation error and send button.
 * @param {object} props Draft, input state and event handlers from ChatBox.
 */
function ChatForm(props) {
    // Keep focus on the current control when the composer becomes unavailable.
    return (
        <form className="chat-form" onSubmit={props.handleSubmit}>
            <label className="visually-hidden" htmlFor="message">
                Your message
            </label>

            <input
                id="message"
                type="text"
                placeholder="Type your question..."
                value={props.draft}
                autoFocus={props.focusOnMount}
                readOnly={props.disabled}
                aria-disabled={props.disabled}
                tabIndex={props.disabled ? -1 : undefined}
                aria-invalid={Boolean(props.error)}
                aria-describedby={props.error ? 'chat-input-error' : undefined}
                onChange={event => props.setDraft(event.target.value)}
            />
            <button type="submit" aria-disabled={props.disabled} tabIndex={props.disabled ? -1 : undefined}>
                Send
                <svg
                    className="send-icon"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                >
                    <line x1="4" y1="12" x2="18" y2="12" />
                    <polyline points="13 7 18 12 13 17" />
                </svg>
            </button>
        </form>
    )
}

export default ChatForm

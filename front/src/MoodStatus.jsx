import { getMoodLevel } from './moodLevel.js'

/**
 * Show availability and allow a score reset only during an active chat.
 * @param {object} props Connection, session and reset state from App.
 */
function MoodStatus(props) {
    const level = getMoodLevel(props.mood)
    const showMood = props.isOnline && !props.sessionEnded
    const resetDisabled = !showMood || props.isResetting
    const connection = props.isOnline ? 'online' : 'offline'
    const status = props.isOnline && props.sessionEnded
        ? 'Backend online · Steve Jobs has left'
        : `Steve Jobs is ${connection}`

    return (
        <section className="mood-controls" aria-label="Chat status">
            <div className="mood-summary" role="status">
                <span className={`connection-status connection-${connection}`}>
                    {status}
                </span>
                {showMood && <span className={`mood-label ${level.badgeClass}`}>Mood: {level.label}</span>}
            </div>

            <button
                className="mood-reset"
                type="button"
                onClick={props.onReset}
                aria-disabled={resetDisabled}
                tabIndex={resetDisabled ? -1 : undefined}
            >
                {props.isResetting ? 'Resetting...' : 'Reset mood'}
            </button>

            {props.resetError && (
                <p className="mood-reset-error" role="alert">
                    {props.resetError}
                </p>
            )}
        </section>
    )
}

export default MoodStatus

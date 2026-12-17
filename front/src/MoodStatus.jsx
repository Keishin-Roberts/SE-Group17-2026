import { getMoodLevel } from './moodLevel.js'

// Display the status badge and its reset control.
function MoodStatus(props) {
    const level = getMoodLevel(props.mood)
    let colour = 'mood-offline'
    let status = 'Steve Jobs is offline'

    if (props.isOnline) {
        colour = props.sessionEnded ? 'mood-neutral' : level.badgeClass
        status = props.sessionEnded
            ? 'Backend online · Steve Jobs has left'
            : `Steve Jobs is online · ${level.label}`
    }

    return (
        <div className="mood-controls">
            <div className={`mood-status ${colour}`} role="status">
                {status}
            </div>

            <button
                className="mood-reset"
                type="button"
                onClick={props.onReset}
                disabled={!props.isOnline || props.isResetting || props.sessionEnded}
            >
                {props.isResetting ? 'Resetting...' : 'Reset mood'}
            </button>

            {props.resetError && (
                <p className="mood-reset-error" role="alert">
                    {props.resetError}
                </p>
            )}
        </div>
    )
}

export default MoodStatus

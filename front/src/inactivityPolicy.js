// Total idle time includes the final ten-second warning period.
export const WARNING_PERIOD_MS = 10000

export function getInactivityDelay(mood, hasWarned) {
    if (hasWarned) return WARNING_PERIOD_MS
    if (mood < 50) return 30000 - WARNING_PERIOD_MS
    if (mood < 60) return 60000 - WARNING_PERIOD_MS
    return 90000 - WARNING_PERIOD_MS
}

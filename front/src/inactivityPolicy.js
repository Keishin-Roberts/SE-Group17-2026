// Total idle time includes the final ten-second warning period.
export const WARNING_PERIOD_MS = 10000

/**
 * Calculate the delay until the next timer event.
 * @param {number} mood Current score.
 * @param {boolean} hasWarned Whether the final warning has appeared.
 * @returns {number} Milliseconds until the warning or withdrawal.
 */
export function getInactivityDelay(mood, hasWarned) {
    if (hasWarned) return WARNING_PERIOD_MS
    if (mood < 50) return 30000 - WARNING_PERIOD_MS
    if (mood < 60) return 60000 - WARNING_PERIOD_MS
    return 90000 - WARNING_PERIOD_MS
}

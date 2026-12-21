/**
 * Choose a matching portrait and badge.
 * @param {number} mood Score from 0 to 100.
 * @returns {{name: string, label: string, badgeClass: string}} Display settings.
 */
export function getMoodLevel(mood) {
    if (mood >= 80) {
        return { name: 'delighted', label: 'Delighted', badgeClass: 'mood-very-positive' }
    }
    if (mood >= 60) {
        return { name: 'happy', label: 'Happy', badgeClass: 'mood-positive' }
    }
    if (mood <= 25) {
        return { name: 'furious', label: 'Furious', badgeClass: 'mood-very-negative' }
    }
    if (mood < 50) {
        return { name: 'annoyed', label: 'Annoyed', badgeClass: 'mood-negative' }
    }
    return { name: 'calm', label: 'Calm', badgeClass: 'mood-neutral' }
}

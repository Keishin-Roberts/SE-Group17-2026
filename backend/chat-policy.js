const moodGroups = [
  { minimum: 60, tone: 'positive' },
  { minimum: 50, tone: 'neutral' },
  { minimum: 0, tone: 'negative' }
]

// Use the session mood before applying the current event's mood change.
function getMoodGroup(mood) {
  return moodGroups.find(group => mood >= group.minimum)
}

/**
 * Choose the tone before applying the new message score.
 * @param {number} mood Current score.
 * @returns {"negative"|"neutral"|"positive"} Reply group.
 */
function getReplyTone(mood) {
  return getMoodGroup(mood).tone
}

module.exports = { getReplyTone }

const moodGroups = [
  { minimum: 60, tone: 'positive' },
  { minimum: 50, tone: 'neutral' },
  { minimum: 0, tone: 'negative' }
]

// Use the session mood before applying the current event's mood change.
function getMoodGroup(mood) {
  return moodGroups.find(group => mood >= group.minimum)
}

function getReplyTone(mood) {
  return getMoodGroup(mood).tone
}

module.exports = { getReplyTone }

const moodGroups = [
  { minimum: 60, tone: 'positive', withdrawalChance: 0.1 },
  { minimum: 50, tone: 'neutral', withdrawalChance: 0.3 },
  { minimum: 0, tone: 'negative', withdrawalChance: 0.6 }
]

// Use the session mood before applying the current event's mood change.
function getMoodGroup(mood) {
  return moodGroups.find(group => mood >= group.minimum)
}

function getReplyTone(mood) {
  return getMoodGroup(mood).tone
}

function shouldWithdraw(mood, hasWarned, random = Math.random) {
  return hasWarned && random() < getMoodGroup(mood).withdrawalChance
}

module.exports = { getReplyTone, shouldWithdraw }

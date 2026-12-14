const assert = require('node:assert/strict')
const { test } = require('node:test')
const { getReplyTone } = require('./chat-policy')

const cases = [
  { moods: [0, 49], tone: 'negative' },
  { moods: [50, 59], tone: 'neutral' },
  { moods: [60, 100], tone: 'positive' }
]

test('reply tones cover all mood values, including group boundaries', () => {
  for (const { moods: [minimum, maximum], tone } of cases) {
    for (let mood = minimum; mood <= maximum; mood++) {
      assert.equal(getReplyTone(mood), tone, `Mood ${mood}`)
    }
  }
})

test('inactivity periods follow mood and allow ten seconds after the warning', async () => {
  const { getInactivityDelay } = await import('../front/src/inactivityPolicy.js')
  for (const [mood, warningDelay] of [[0, 20000], [49, 20000], [50, 50000], [59, 50000], [60, 80000], [100, 80000]]) {
    assert.equal(getInactivityDelay(mood, false), warningDelay)
    assert.equal(getInactivityDelay(mood, true), 10000)
  }
})

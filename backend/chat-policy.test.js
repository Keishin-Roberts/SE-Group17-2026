const assert = require('node:assert/strict')
const { test } = require('node:test')
const { getReplyTone, shouldWithdraw } = require('./chat-policy')

const cases = [
  { moods: [0, 49], tone: 'negative', chance: 0.6 },
  { moods: [50, 59], tone: 'neutral', chance: 0.3 },
  { moods: [60, 100], tone: 'positive', chance: 0.1 }
]

test('reply tones cover all mood values, including group boundaries', () => {
  for (const { moods: [minimum, maximum], tone } of cases) {
    for (let mood = minimum; mood <= maximum; mood++) {
      assert.equal(getReplyTone(mood), tone, `Mood ${mood}`)
    }
  }
})

test('the first timeout always warns without taking a withdrawal roll', () => {
  for (const { moods } of cases) {
    for (const mood of moods) {
      assert.equal(shouldWithdraw(mood, false, () => assert.fail('Unexpected withdrawal roll')), false)
    }
  }
})

test('after a warning, withdrawal requires a roll below the mood group threshold', () => {
  for (const { moods, chance } of cases) {
    for (const mood of moods) {
      assert.equal(shouldWithdraw(mood, true, () => chance - 0.001), true, `Mood ${mood}`)
      assert.equal(shouldWithdraw(mood, true, () => chance), false, `Mood ${mood}`)
    }
  }
})

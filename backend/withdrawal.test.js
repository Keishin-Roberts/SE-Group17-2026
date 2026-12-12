const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')
const express = require('express')
const chatRoute = require('./routes/chat')
const moodRoute = require('./routes/mood')
const { changeMood, isSessionEnded } = require('./mood')
const inactivity = require('./data/inactivity.json')

const allStayReplies = inactivity.levels.flatMap(level => level.stayReplies)
const allLeaveReplies = inactivity.levels.flatMap(level => level.leaveReplies)

function sessionAtMood(mood) {
  const sessionId = randomUUID()
  changeMood(mood - 50, sessionId)
  return sessionId
}

// Runs the tests against a real server on a free port, with Math.random fixed when given.
async function withServer(run) {
  const app = express()
  app.use(express.json())
  app.use('/api/chat', chatRoute)
  app.use('/api/mood', moodRoute)
  const server = await new Promise(resolve => {
    const started = app.listen(0, () => resolve(started))
  })
  const base = `http://localhost:${server.address().port}/api`
  const send = async (message, sessionId) => {
    const response = await fetch(`${base}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, sessionId })
    })
    return { status: response.status, data: await response.json() }
  }
  try {
    await run(send, base)
  } finally {
    server.close()
  }
}

// Gives a warning, then makes Steve leave on the next nudge. Returns the session id.
async function endByInactivity(send) {
  const sessionId = sessionAtMood(50)
  await withRandom(0, async () => {
    await send('@', sessionId)
    await send('@', sessionId)
  })
  assert.equal(isSessionEnded(sessionId), true)
  return sessionId
}

// Replaces Math.random while fn runs, so leave/stay rolls are predictable.
async function withRandom(value, fn) {
  const original = Math.random
  Math.random = () => value
  try {
    await fn()
  } finally {
    Math.random = original
  }
}

test('the first inactivity event is always a warning, even when a roll would leave', async () => {
  await withServer(async send => {
    await withRandom(0, async () => {
      for (const mood of [100, 50, 30]) {
        const sessionId = sessionAtMood(mood)
        const { status, data } = await send('@', sessionId)
        assert.equal(status, 200)
        assert.ok(allStayReplies.includes(data.reply), `Mood ${mood}: ${data.reply}`)
        assert.equal(data.ended, undefined)
        assert.equal(data.mood, mood + inactivity.mood)
      }
    })
  })
})

test('the first warning takes priority over the low-mood exit', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(15)
    const { data } = await send('@', sessionId)
    assert.ok(allStayReplies.includes(data.reply))
    assert.equal(data.mood, 5)
    assert.equal(isSessionEnded(sessionId), false)
  })
})

test('after a warning, a nudge that takes the mood to the limit always ends the session', async () => {
  await withServer(async send => {
    // 0.99 is above every withdrawal chance, so only the low-mood rule can make him leave
    await withRandom(0.99, async () => {
      const sessionId = sessionAtMood(inactivity.leaveAtMood + 20)
      await send('@', sessionId)
      const { data } = await send('@', sessionId)
      assert.ok(allLeaveReplies.includes(data.reply))
      assert.equal(data.ended, true)
      assert.equal(data.mood, inactivity.leaveAtMood)
    })
  })
})

test('ordinary messages are answered at any mood, only silence makes Steve leave', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(0)
    const { status, data } = await send('blah blah', sessionId)
    assert.equal(status, 200)
    assert.equal(data.ended, undefined)
    assert.equal(isSessionEnded(sessionId), false)
  })
})

test('after a warning Steve either stays with a nudge or leaves with a final reply', async () => {
  await withServer(async send => {
    // A roll of 0.99 is above every withdrawal chance, so he stays
    await withRandom(0.99, async () => {
      const sessionId = sessionAtMood(80)
      await send('@', sessionId)
      const { data } = await send('@', sessionId)
      assert.ok(allStayReplies.includes(data.reply))
      assert.equal(isSessionEnded(sessionId), false)
    })

    // A roll of 0 is below every withdrawal chance, so he leaves
    await withRandom(0, async () => {
      const sessionId = sessionAtMood(80)
      await send('@', sessionId)
      const { status, data } = await send('@', sessionId)
      assert.equal(status, 200)
      assert.ok(allLeaveReplies.includes(data.reply))
      assert.deepEqual(Object.keys(data).sort(), ['ended', 'mood', 'reply'])
      assert.equal(data.ended, true)
      assert.equal(data.mood, 60)
      assert.doesNotMatch(data.reply, /\(Mood: \d+\/100\)/)
    })
  })
})

test('a real message clears the warning, so the next silence is a warning again', async () => {
  await withServer(async send => {
    await withRandom(0, async () => {
      const sessionId = sessionAtMood(80)
      await send('@', sessionId)
      await send('tell me about the iphone', sessionId)
      const { data } = await send('@', sessionId)
      assert.ok(allStayReplies.includes(data.reply))
      assert.equal(isSessionEnded(sessionId), false)
    })
  })
})

test('an ended session rejects further messages and inactivity with 409', async () => {
  await withServer(async (send, base) => {
    const sessionId = await endByInactivity(send)

    for (const message of ['tell me about apple', '@']) {
      const { status, data } = await send(message, sessionId)
      assert.equal(status, 409)
      assert.equal(data.ended, true)
    }

    const mood = await (await fetch(`${base}/mood?sessionId=${sessionId}`)).json()
    assert.equal(mood.ended, true)
  })
})

test('sessions are separate: one ending does not affect another', async () => {
  await withServer(async send => {
    const other = sessionAtMood(50)
    await endByInactivity(send)
    const { status } = await send('tell me about the iphone', other)
    assert.equal(status, 200)
    assert.equal(isSessionEnded(other), false)
  })
})

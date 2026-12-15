const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')
const express = require('express')
const chatRoute = require('./routes/chat')
const moodRoute = require('./routes/mood')
const { changeMood, isSessionEnded } = require('./mood')
const inactivity = require('./data/inactivity.json')

function sessionAtMood(mood) {
  const sessionId = randomUUID()
  changeMood(mood - 50, sessionId)
  return sessionId
}

test('every inactivity warning states the deadline without asking a competing question', () => {
  for (const level of inactivity.levels) {
    for (const warning of level.stayReplies) {
      assert.match(warning, /ten (?:more )?seconds/i, level.name)
      assert.doesNotMatch(warning, /\?/, level.name)
    }
  }
})

async function withServer(run) {
  const app = express()
  app.use(express.json())
  app.use('/api/chat', chatRoute)
  app.use('/api/mood', moodRoute)
  const server = await new Promise(resolve => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started))
  })
  const base = `http://127.0.0.1:${server.address().port}/api`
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
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

test('a warning preserves mood and withdrawal then ends the session at zero', async () => {
  await withServer(async send => {
    for (const mood of [0, 25, 49, 50, 59, 60, 80, 100]) {
      const sessionId = sessionAtMood(mood)
      const level = inactivity.levels.find(entry => mood >= entry.minMood)
      const warning = await send('@', sessionId)
      assert.equal(warning.status, 200)
      assert.ok(level.stayReplies.includes(warning.data.reply))
      assert.equal(warning.data.mood, mood)
      assert.equal(isSessionEnded(sessionId), false)

      const leaving = await send('#', sessionId)
      assert.equal(leaving.status, 200)
      assert.ok(level.leaveReplies.includes(leaving.data.reply))
      assert.equal(leaving.data.mood, 0)
      assert.equal(leaving.data.ended, true)
      assert.equal(isSessionEnded(sessionId), true)
      assert.doesNotMatch(leaving.data.reply, /\(Mood: \d+\/100\)/)
    }
  })
})

test('withdrawal requires a warning and an accepted message starts a new cycle', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(50)
    assert.equal((await send('#', sessionId)).status, 400)
    await send('@', sessionId)
    assert.equal((await send('apple', sessionId)).status, 200)
    assert.equal((await send('#', sessionId)).status, 400)
    assert.equal(isSessionEnded(sessionId), false)
    assert.equal((await send('@', sessionId)).status, 200)
    assert.equal((await send('#', sessionId)).data.ended, true)
  })
})

test('an ended session rejects further chat without ending another session', async () => {
  await withServer(async (send, base) => {
    const ended = sessionAtMood(50)
    const other = sessionAtMood(50)
    await send('@', ended)
    await send('#', ended)
    assert.equal((await send('apple', ended)).status, 409)
    assert.equal((await send('apple', other)).status, 200)
    const mood = await (await fetch(`${base}/mood?sessionId=${ended}`)).json()
    assert.deepEqual(mood, { mood: 0, ended: true })
  })
})

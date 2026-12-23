const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')
const express = require('express')
const chatRoute = require('./routes/chat')
const moodRoute = require('./routes/mood')
const { changeMood, isSessionEnded } = require('./mood')
const inactivity = require('./data/inactivity.json')
const { insult } = require('./data/conversation.json')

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

test('invalid chat inputs and session IDs return JSON errors without changing mood', async () => {
  await withServer(async (send, base) => {
    const sessionId = sessionAtMood(45)
    const post = (path, body) => fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })

    for (const message of [undefined, null, 42, { text: 'Apple' }, '  ']) {
      const result = await send(message, sessionId)
      assert.equal(result.status, 400)
      assert.equal(result.data.error, 'Message must be a non-empty string')
    }

    const withoutBody = await fetch(base + '/chat', { method: 'POST' })
    assert.equal(withoutBody.status, 400)
    assert.equal((await withoutBody.json()).error, 'Message must be a non-empty string')

    for (const invalidId of ['', ' ', null, [], 42]) {
      const chat = await send('Apple', invalidId)
      assert.equal(chat.status, 400)
      assert.equal(chat.data.error, 'Invalid session ID')
      const reset = await post('/mood/reset', { sessionId: invalidId })
      assert.equal(reset.status, 400)
      assert.equal((await reset.json()).error, 'Invalid session ID')
    }

    for (const path of ['/mood?sessionId=', '/mood?sessionId=a&sessionId=b']) {
      const mood = await fetch(base + path)
      assert.equal(mood.status, 400)
      assert.equal((await mood.json()).error, 'Invalid session ID')
    }

    const mood = await fetch(base + '/mood?sessionId=' + sessionId)
    assert.deepEqual(await mood.json(), { mood: 45, ended: false })

    const punctuation = await send("Tell me about Apple's R&D. Could it cost $300?", sessionId)
    assert.equal(punctuation.status, 200)
    assert.equal(typeof punctuation.data.reply, 'string')
  })
})

test('chat accepts 150 characters and rejects 151 without changing mood', async () => {
  await withServer(async (send, base) => {
    const sessionId = sessionAtMood(50)
    const atLimit = 'Apple ' + 'x'.repeat(143) + '🙂'
    const tooLong = await send(atLimit + '!', sessionId)
    assert.equal(tooLong.status, 400)
    assert.equal(tooLong.data.error, 'Messages can contain up to 150 characters.')

    const mood = await fetch(base + '/mood?sessionId=' + sessionId)
    assert.deepEqual(await mood.json(), { mood: 50, ended: false })

    const accepted = await send(' ' + atLimit + ' ', sessionId)
    assert.equal(accepted.status, 200)
    assert.equal(typeof accepted.data.reply, 'string')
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

test('reset keeps the last offer and cannot reopen an ended session', async () => {
  await withServer(async (send, base) => {
    const sessionId = randomUUID()
    const reset = () => fetch(base + '/mood/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    })
    await send('You are an idiot', sessionId)
    await send('What do you think of the Apple Watch?', sessionId)
    assert.deepEqual(await (await reset()).json(), { mood: 50 })
    const answer = await send('yes', sessionId)
    assert.match(answer.data.reply, /iphone/i)
    await send('@', sessionId)
    await reset()
    assert.equal((await send('#', sessionId)).data.ended, true)
    assert.equal((await reset()).status, 409)
  })
})

test('reset preserves the remaining ideas and the current category', async () => {
  await withServer(async (send, base) => {
    const sessionId = randomUUID()
    const ideas = require('./data/ideas.json')['idea app'].replies
    const remaining = new Set(ideas)
    for (let i = 0; i < ideas.length; i++) {
      const { data } = await send(i ? 'another one' : 'Give me an app idea', sessionId)
      const idea = ideas.find(text => data.reply.endsWith(text))
      assert.ok(remaining.delete(idea), data.reply)
      const response = await fetch(base + '/mood/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId })
      })
      assert.deepEqual(await response.json(), { mood: 50 })
    }
  })
})

test('two insults in a row end the session at every tone, whether repeated or different', async () => {
  await withServer(async send => {
    for (const [mood, tone] of [[100, 'positive'], [60, 'neutral'], [40, 'negative'], [0, 'negative']]) {
      for (const second of ['you are an idiot', 'you are stupid', 'you are an idoit']) {
        const sessionId = sessionAtMood(mood)
        const first = await send('you are an idiot', sessionId)
        assert.equal(first.status, 200)
        assert.equal(first.data.ended, undefined)
        assert.equal(first.data.mood, Math.max(0, mood - 15))
        assert.equal(isSessionEnded(sessionId), false)

        // The final reply uses the mood left by the first insult.
        const toneAfter = mood === 60 ? 'negative' : tone
        const { status, data } = await send(second, sessionId)
        assert.equal(status, 200)
        assert.ok(insult.leaveReplies[toneAfter].includes(data.reply), data.reply)
        assert.equal(data.mood, 0)
        assert.equal(data.ended, true)
        assert.equal((await send('apple', sessionId)).status, 409)
      }
    }
  })
})

test('any other message between insults keeps Steve in the conversation', async () => {
  await withServer(async send => {
    // A factual topic, short replies, an unknown message, an idea request and an apology.
    for (const between of ['apple', 'ok', 'why', '7', 'zzzzzzzzzzzz', 'give me an idea', 'sorry']) {
      const sessionId = sessionAtMood(50)
      await send('you are an idiot', sessionId)
      await send(between, sessionId)
      const { status, data } = await send('you are an idiot', sessionId)
      assert.equal(status, 200, between)
      assert.equal(data.ended, undefined, between)
      assert.equal(isSessionEnded(sessionId), false, between)
    }
  })
})

test('an inactivity warning does not clear the first insult', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(50)
    await send('you are an idiot', sessionId)
    await send('@', sessionId)
    assert.equal((await send('you are stupid', sessionId)).data.ended, true)
  })
})

test('repeating other messages or reaching zero mood does not make Steve leave', async () => {
  await withServer(async send => {
    for (const message of ['apple', 'android', 'zzzzzzzzzzzz']) {
      const sessionId = sessionAtMood(5)
      for (let count = 0; count < 4; count++) {
        const { status, data } = await send(message, sessionId)
        assert.equal(status, 200, message)
        assert.equal(data.ended, undefined, message)
      }
    }
  })
})

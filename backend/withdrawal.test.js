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

test('two direct insults use the same warnings and farewell at every mood', async () => {
  assert.equal(insult.replies.length, 2)
  assert.equal(insult.leaveReplies.length, 1)
  await withServer(async send => {
    for (const mood of [100, 60, 40, 26]) {
      for (const second of ['you are an idiot', 'you are stupid', 'you are an idoit']) {
        const sessionId = sessionAtMood(mood)
        const first = await send('you are an idiot', sessionId)
        assert.equal(first.status, 200)
        assert.equal(first.data.ended, undefined)
        assert.equal(first.data.mood, Math.max(0, mood - 15))
        assert.ok(insult.replies.includes(first.data.reply), first.data.reply)
        assert.equal(isSessionEnded(sessionId), false)

        const { status, data } = await send(second, sessionId)
        assert.equal(status, 200)
        assert.equal(data.reply, insult.leaveReplies[0])
        assert.equal(data.mood, 0)
        assert.equal(data.ended, true)
        assert.equal((await send('apple', sessionId)).status, 409)
      }
    }
  })
})

test('ordinary messages and a mood reset preserve the first insult', async () => {
  await withServer(async send => {
    // A factual topic, short replies, an unknown message, an idea request and an apology.
    for (const between of ['apple', 'ok', 'why', '7', 'zzzzzzzzzzzz', 'give me an idea', 'sorry']) {
      const sessionId = sessionAtMood(50)
      await send('you are an idiot', sessionId)
      await send(between, sessionId)
      const { status, data } = await send('you are an idiot', sessionId)
      assert.equal(status, 200, between)
      assert.equal(data.ended, true, between)
      assert.equal(isSessionEnded(sessionId), true, between)
    }
  })
  await withServer(async (send, base) => {
    const sessionId = sessionAtMood(50)
    await send("Steve, you're a moron!", sessionId)
    const reset = await fetch(`${base}/mood/reset`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId })
    })
    assert.equal(reset.status, 200)
    assert.equal((await send('you are stupid', sessionId)).data.ended, true)
    const fresh = await send('you are stupid', sessionAtMood(50))
    assert.ok(insult.replies.includes(fresh.data.reply))
    assert.equal(fresh.data.ended, undefined)
  })
})

test('references to insults and negated statements carry no strike or mood penalty', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(50)
    for (const message of [
      'What does moron mean?', 'What does liar mean?', 'My friend called me a moron.',
      'The witness was a liar.', 'You are not a moron.', "You're not a liar.", "You're not useless.",
      '"You are a moron."', 'Are you a moron?', 'moron', 'Tell me what “shut up” means.'
    ]) {
      const { status, data } = await send(message, sessionId)
      assert.equal(status, 200, message)
      assert.equal(data.mood, 50, message)
      assert.equal(data.ended, undefined, message)
    }
    assert.ok(insult.replies.includes((await send('you are an idiot', sessionId)).data.reply))
    const information = await send('Tell me about the iPhone.', sessionId)
    assert.match(information.data.reply, /iPhone/i)
    assert.equal((await send('shut up', sessionId)).data.ended, true)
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

test('British slang and common English insults count when directed at Steve', async () => {
  await withServer(async send => {
    for (const message of [
      'You absolute muppet!', 'Steve, you bloody plonker.', 'Steve, pillock!',
      'You are a numpty.', 'Piss off!', 'You are a complete jackass.',
      "You're a hypocrite.", 'You are a waste of space.', 'You absolute dimwti!',
      "You're full of shit.", 'You are an asshole.', 'a piece of shit!'
    ]) {
      const { status, data } = await send(message, sessionAtMood(50))
      assert.equal(status, 200, message)
      assert.ok(insult.replies.includes(data.reply), message)
      assert.equal(data.mood, 35, message)
      assert.equal(data.ended, undefined, message)
    }

    const sessionId = sessionAtMood(50)
    assert.equal((await send('fuck off', sessionId)).data.mood, 35)
    const second = await send('piece of shit', sessionId)
    assert.deepEqual(second.data, { reply: insult.leaveReplies[0], mood: 0, ended: true })
  })
})

test('new insult words in quotations, negations and product criticism do not count', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(50)
    for (const message of [
      'What does pillock mean?', 'My friend called me a plonker.', 'The witness was a jackass.',
      'You are not a muppet.', 'Steve, you are not a clown.',
      '"piece of shit"', 'He said "piss off".', 'That charger is a piece of crap.'
    ]) {
      const { data } = await send(message, sessionId)
      assert.equal(data.mood, 50, message)
      assert.equal(data.ended, undefined, message)
    }
    const product = await send('The iPhone is a piece of shit.', sessionId)
    assert.match(product.data.reply, /iPhone/i)
    assert.equal(product.data.ended, undefined)
    const first = await send('You absolute plonker!', sessionId)
    assert.ok(insult.replies.includes(first.data.reply))
    assert.equal(first.data.ended, undefined)
  })
})

test('a chat turn that lowers mood to 10 or below ends the session', async () => {
  await withServer(async send => {
    for (const [message, penalty] of [['zzzzzzzzzzzz', 5], ['you are an idiot', 15]]) {
      for (const resultingMood of [11, 10, 9, 0]) {
        const sessionId = sessionAtMood(resultingMood + penalty)
        const { status, data } = await send(message, sessionId)
        assert.equal(status, 200)
        if (resultingMood === 11) {
          assert.equal(data.mood, 11)
          assert.equal(data.ended, undefined)
        } else {
          assert.equal(data.reply, "I've had enough for now. Goodbye.")
          assert.equal(data.mood, 0)
          assert.equal(data.ended, true)
          assert.equal((await send('apple', sessionId)).status, 409)
        }
      }
    }
  })
})

test('the threshold also applies when an unclear reply loses mood while an offer is pending', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(15)
    assert.equal((await send('Compare iPhone and iPad', sessionId)).data.mood, 15)
    const { data } = await send('zzzzzzzzzzzz', sessionId)
    assert.deepEqual(data, { reply: "I've had enough for now. Goodbye.", mood: 0, ended: true })
  })
})

test('unchanged or improving mood does not trigger low-mood withdrawal', async () => {
  await withServer(async send => {
    const sessionId = sessionAtMood(1)
    const clarification = await send('123', sessionId)
    assert.equal(clarification.data.mood, 1)
    assert.equal(clarification.data.ended, undefined)
    const positive = await send('sorry', sessionId)
    assert.ok(positive.data.mood > 1 && positive.data.mood <= 10)
    assert.equal(positive.data.ended, undefined)
  })
})

const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')
const express = require('express')
const chatRoute = require('./routes/chat')
const { changeMood, endSession, getLastTurn } = require('./mood')
const conversation = require('./data/conversation.json')
const ideas = require('./data/ideas.json')
const inactivity = require('./data/inactivity.json')
const { matchIntent } = require('./intent-matcher')
const { getReplyTone } = require('./chat-policy')
const { shortReply, correctShortReply, withFollowUp } = require('./chat-replies')
const shortReplies = require('./data/short-replies.json')
const followUps = require('./data/follow-ups.json')
const productNames = require('./data/apple-product-names.json')
const { getProductChoices, pickProductChoice } = require('./apple-products')

const historicalRedirectTargets = {
  "ipados": "ipad",
  "apple watch": "iphone",
  "watchos": "multitouch",
  "airpods": "ipod",
  "vision pro": "macintosh",
  "visionos": "xerox parc",
  "apple silicon": "intel",
  "apple intelligence": "siri",
  "apple pay": "privacy",
  "apple music": "itunes",
  "touch id": "iphone",
  "face id": "privacy",
  "apple pencil": "multitouch",
  "ipad pro": "ipad",
  "airtag": "privacy",
  "homepod": "ipod",
  "apple tv plus": "apple tv",
  "apple arcade": "app store",
  "apple fitness plus": "ipod",
  "apple maps": "iphone",
  "swift programming": "app store",
  "dynamic island": "design",
  "modern iphone": "iphone launch",
  "iphone usb c": "iphone",
  "iphone 4s": "siri",
  "later ipad": "ipad",
  "later apple tv": "apple tv",
  "mac studio": "macintosh",
  "icloud": "mobileme",
  "later ios": "ios",
  "macos": "mac os x",
  "tvos": "apple tv",
  "carplay": "iphone",
  "apple one": "itunes",
  "apple news": "ipad",
  "apple card": "privacy",
  "apple cash": "privacy",
  "apple wallet": "app store",
  "icloud plus": "mobileme",
  "find my app": "find my iphone",
  "apple health app": "iphone",
  "homekit": "app store",
  "apple books": "ibooks",
  "apple podcasts": "itunes",
  "imac pro": "imac",
  "later macbook": "macbook air",
  "apple displays": "retina display",
  "iphone magsafe": "magsafe",
  "lightning connector": "iphone",
  "airplay 2": "airplay",
  "apple tv app": "apple tv",
  "facetime shareplay": "facetime",
  "apple games": "app store",
  "apple creator studio": "ilife",
  "siri ai": "siri",
  "apple invites": "mobileme",
  "ios 5": "ios",
  "imessage": "iphone",
  "beats": "ipod",
  "airdrop ios": "airdrop",
  "later thunderbolt": "thunderbolt",
  "iphone satellite": "iphone",
  "screen time": "design",
  "continuity": "macintosh",
  "final cut ipad": "final cut pro",
  "later logic pro": "logic pro",
}
const afterHisLifetime = /after my (?:time|death)|before I died\. It went on sale afterward|I died before it went live/i

test('later Apple topics offer only a related subject Jobs knew', () => {
  const redirects = Object.keys(followUps).filter(topic => followUps[topic].historicalRedirect)
  assert.deepEqual(redirects.sort(), Object.keys(historicalRedirectTargets).sort())

  for (const [topic, target] of Object.entries(historicalRedirectTargets)) {
    const followUp = followUps[topic]
    assert.equal(followUp.next, target, topic)
    assert.equal(followUp.detail, undefined, topic)
    assert.ok(!followUps[target].historicalRedirect, topic)

    const entry = conversation[topic]
    for (const reply of [...entry.replies, ...Object.values(entry.moodReplies).flat()]) {
      assert.match(reply, afterHisLifetime, topic)
      assert.doesNotMatch(reply, /\?|\b20(?:1[2-9]|[2-9]\d)\b/, topic)
      assert.doesNotMatch(reply, /\b(?:IPadOS|WatchOS|VisionOS)\b/, topic)
    }
  }
})

test('every knowledge topic has a valid, answerable follow-up in each mood', () => {
  const excluded = new Set(['greeting', 'how are you', 'goodbye', 'thanks', 'sorry', 'compliment', 'insult', 'joke', 'no-response', 'double-no-response'])
  for (const [topic, entry] of Object.entries(conversation)) {
    if (excluded.has(topic)) continue
    const linked = followUps[topic]
    assert.ok(linked, `Missing follow-up for ${topic}`)
    assert.ok(conversation[linked.next] && linked.next !== topic && !excluded.has(linked.next), topic)
    assert.match(linked.question, /\?$/)
    // Consecutive affirmative answers should not bounce between two topics.
    assert.notEqual(followUps[linked.next]?.next, topic, topic)
    for (const reply of entry.replies) assert.doesNotMatch(reply, /\?/, topic)

    for (const mood of [25, 50, 75]) {
      for (const reply of entry.moodReplies[getReplyTone(mood)]) {
        const offer = withFollowUp({ topic, reply }, mood)
        assert.equal(offer.followUp, linked.question, topic)
        assert.equal(offer.offeredTopic, linked.next, topic)
        const accepted = shortReply('yes', mood, offer)
        assert.ok(conversation[linked.next].moodReplies[getReplyTone(mood)].includes(accepted.reply), topic)
        assert.equal(accepted.topic, linked.next)
        const declined = shortReply('no', mood, offer)
        assert.equal(declined.offeredTopic, undefined)
        const clarification = shortReply('which one?', mood, offer)
        assert.equal(clarification.offeredTopic, linked.next, topic)
        const more = shortReply('like what?', mood, offer)
        assert.ok(conversation[linked.next].moodReplies[getReplyTone(mood)].includes(more.reply), topic)
        const waiting = shortReply("I'm still here", mood, offer)
        assert.equal(waiting.offeredTopic, offer.offeredTopic, topic)
        assert.notEqual(waiting.reply, accepted.reply)
        assert.ok(conversation[linked.next].moodReplies[getReplyTone(mood)].includes(shortReply('yes', mood, waiting).reply))
        const reason = shortReply('why?', mood, offer)
        assert.equal(typeof reason.reply, 'string')
        assert.doesNotMatch(reason.reply, /\bundefined\b/)
      }
    }
  }
})

test('displayed subject menus support ordinal choices without guessing the wrong topic', () => {
  const menus = [
    ['the Macintosh, Apple or design', ['macintosh', 'apple', 'design']]
  ]
  const displayedReplies = [
    ...Object.values(conversation).flatMap(entry => [...entry.replies, ...Object.values(entry.moodReplies || {}).flat()]),
    ...Object.values(shortReplies).flatMap(group => ['positive', 'neutral', 'negative'].flatMap(tone => group[tone]))
  ]
  for (const [wording, topics] of menus) {
    const replies = displayedReplies.filter(reply => reply.includes(wording))
    assert.ok(replies.length > 0)
    for (const reply of replies) {
      for (const mood of [25, 50, 75]) {
        for (const [index, input] of ['the first one', 'no, the second one', 'option three please'].entries()) {
          const selected = shortReply(input, mood, { reply })
          assert.equal(selected.topic, topics[index], reply + ': ' + input)
          assert.ok(conversation[topics[index]].moodReplies[getReplyTone(mood)].includes(selected.reply))
        }
      }
    }
  }
  for (const text of ['what was the first iPhone', 'tell me about the second Apple computer', 'what are these three products']) {
    assert.equal(shortReply(text, 50, { reply: 'Pick the Macintosh, Apple or design.' }), null)
  }
})

test('bare digits select only from an active numbered product list', () => {
  const subjectMenu = { reply: 'Ask me about the Macintosh, Apple or design.' }
  const productMenu = {
    reply: 'We can talk about 1. iPhone or 2. iPad. Which one should we talk about first?',
    productChoices: getProductChoices('iPhone versus iPad')
  }
  for (const input of ['1', '2', '3', '123']) {
    assert.equal(shortReply(input, 50, {}).topic, undefined)
    assert.equal(shortReply(input, 50, subjectMenu).topic, undefined)
  }
  for (const input of ['0', '3', '123', '-2', '1.5']) {
    const clarification = shortReply(input, 50, productMenu)
    assert.equal(clarification.reply, productMenu.reply, input)
    assert.deepEqual(clarification.productChoices, productMenu.productChoices, input)
  }
  const first = shortReply('1', 50, productMenu)
  assert.equal(first.topic, 'iphone')
  assert.equal(first.productChoices, undefined)
  assert.equal(shortReply('2.', 50, productMenu).topic, 'ipad')
  const clarification = shortReply('2', 50, first)
  assert.equal(clarification.reply, 'Please answer yes or no.')
  assert.equal(clarification.followUp, first.followUp)
  assert.equal(shortReply('yes', 50, clarification).topic, first.offeredTopic)
  assert.equal(shortReply('second one', 50, subjectMenu).topic, 'apple')
  assert.equal(shortReply('second one', 50, productMenu).topic, 'ipad')
  assert.equal(shortReply('iPad', 50, productMenu).topic, 'ipad')
})

test('short answers have a tone at each mood and cannot take over longer questions', () => {
  for (const mood of [0, 49, 50, 59, 60, 100]) {
    const tone = getReplyTone(mood)
    for (const group of Object.values(shortReplies)) {
      for (const phrase of group.phrases) {
        const result = shortReply(phrase, mood, {})
        assert.ok(group[tone].includes(result?.reply), phrase)
      }
    }
    for (const [topic, followUp] of Object.entries(followUps)) {
      assert.ok(conversation[topic], topic)
      const offer = shortReply("That's interesting!", mood, { topic })
      const answer = shortReply('Yes, please.', mood, offer)
      assert.ok(conversation[followUp.next].moodReplies[tone].includes(answer.reply), topic)
    }
  }
  for (const text of ['Why did you leave Apple?', 'Yes, tell me about Pixar', 'No, I meant the iPhone']) {
    assert.equal(shortReply(text, 50, { offeredTopic: 'macintosh' }), null)
  }
  const menu = { reply: 'Pick the Macintosh, Apple or design.' }
  for (const text of ['Well, which one, please?', 'Which of those topics would you recommend?', 'What shall we talk about then?']) {
    assert.equal(shortReply(text, 50, menu).offeredTopic, 'macintosh')
  }
  for (const text of ['Um, what did you build at Pixar?', 'Which topic did you and Woz work on?', 'Could you give me an example of iPhone design?']) {
    assert.equal(shortReply(text, 50, menu), null)
  }
})

test('conversational spelling correction requires a close, unambiguous whole phrase', () => {
  const examples = [
    ['wich one', 'which one'],
    ['yess', 'yes'],
    ['tell me mor', 'tell me more'],
    ['seccond one', 'second one'],
    ['i dont undestand', 'i dont understand'],
    ['Well, wich one, please?', 'which one'],
    ['wich onne', 'which one'],
    ['optoin two', 'option two'],
    ['nnno thanks', null],
    ['nno', 'no']
  ]
  for (const [input, expected] of examples) {
    assert.deepEqual(correctShortReply(input), expected ? { phrase: expected } : null, input)
  }
  assert.deepEqual(correctShortReply('nore'), { ambiguous: true })
  for (const input of ['y', 'ye', 'np', 'yes', 'no', 'yess, but tell me about Pixar', 'tell me mor about AirPods', 'whos pixar', 'i am her']) {
    assert.equal(correctShortReply(input), null, input)
  }
})

test('scored intent needs enough clues and does not override unrelated topics', () => {
  assert.equal(matchIntent('people remember your work', null), 'recognition')
  assert.equal(matchIntent('people remember', null), null)
  assert.equal(matchIntent('people remember your work', 'tim cook'), null)
  assert.equal(matchIntent('apple iphone company began first appeared', null), null)
  assert.equal(matchIntent('how did your friendship with woz begin', 'wozniak'), 'meeting wozniak')
  assert.equal(matchIntent('your friendship with woz', 'wozniak'), null)
  assert.equal(matchIntent('can people try my product early', 'customers'), 'prototype')
  assert.equal(matchIntent('people like my product', null), null)
  assert.equal(matchIntent('my product works so well', null), null)
  assert.equal(matchIntent('how did you get back to apple', 'apple'), 'coming back')
  assert.equal(matchIntent('how did you get back to apple after you left', 'apple'), 'coming back')
  assert.equal(matchIntent('what did apple do back then', 'apple'), null)
  assert.equal(matchIntent('why was the first iphone expensive for customers', 'iphone'), null)
  assert.equal(matchIntent('why did you leave reed college', 'reed college'), 'dropping out')
  assert.equal(matchIntent('tell me about reed college', 'reed college'), null)
  assert.equal(matchIntent('why did you name the company apple', 'apple'), 'apple name')
  assert.equal(matchIntent('what is the name of the apple iphone', 'iphone'), null)
  assert.equal(matchIntent('where did you grow up', null), 'childhood')
  assert.equal(matchIntent('how do plants grow up', null), null)
  assert.equal(matchIntent('why did you purchase pixar', 'pixar'), 'buying pixar')
  assert.equal(matchIntent('why did disney buy pixar', 'disney'), null)
  assert.equal(matchIntent('why did you start next after leaving apple', 'apple'), 'next')
  assert.equal(matchIntent('what happened next with apple', 'apple'), null)
  assert.equal(matchIntent('why did you start next after leaving apple', 'pixar'), null)
  assert.equal(matchIntent('what is your favourite meal', null), 'sushi')
  assert.equal(matchIntent('what food do you like best', 'diet'), 'sushi')
  assert.equal(matchIntent('what is your favourite iphone', 'iphone'), null)
  assert.equal(matchIntent('how old was steve jobs when he died', 'birth'), 'death facts')
  assert.equal(matchIntent('how old was your father when he died', 'birth'), null)
})

test('ordinary conversation topics contain usable responses for every mood', () => {
  const timerTopics = new Set(['no-response', 'double-no-response'])
  const keywordOwners = new Map()
  for (const [name, topic] of Object.entries(conversation)) {
    assert.ok(Array.isArray(topic.keywords) && topic.keywords.length, `${name}: keywords`)
    assert.ok(Array.isArray(topic.replies) && topic.replies.length, `${name}: fallback`)
    for (const keyword of topic.keywords) {
      assert.ok(!keywordOwners.has(keyword), `${keyword}: ${keywordOwners.get(keyword)} and ${name}`)
      keywordOwners.set(keyword, name)
    }
    if (timerTopics.has(name) || name === 'insult') continue
    for (const tone of ['positive', 'neutral', 'negative']) {
      const replies = topic.moodReplies?.[tone]
      assert.ok(Array.isArray(replies) && replies.length >= 2, `${name}: ${tone}`)
      assert.ok(replies.every(reply => typeof reply === 'string' && reply.trim()), `${name}: ${tone} text`)
    }
  }
})

test('idea areas contain usable entries and have no duplicate area keywords', () => {
  const keywordOwners = new Map()
  const ideaOwners = new Map()
  for (const [name, area] of Object.entries(ideas)) {
    assert.ok(Array.isArray(area.keywords) && area.keywords.length, `${name}: keywords`)
    assert.ok(Array.isArray(area.replies) && area.replies.length, `${name}: replies`)
    assert.ok(area.replies.every(reply => typeof reply === 'string' && reply.trim()), `${name}: reply text`)
    for (const idea of area.replies) {
      assert.ok(!ideaOwners.has(idea), `Repeated idea in ${ideaOwners.get(idea)} and ${name}`)
      ideaOwners.set(idea, name)
    }
    for (const keyword of area.keywords) {
      assert.ok(!keywordOwners.has(keyword), `${keyword}: ${keywordOwners.get(keyword)} and ${name}`)
      keywordOwners.set(keyword, name)
    }
  }
  assert.ok(ideaOwners.size >= 1000, `Expected at least 1,000 distinct ideas; found ${ideaOwners.size}`)
})

test('every Apple product topic has a case-insensitive comparison name users can select', () => {
  for (const topic of Object.keys(productNames)) {
    const other = topic === 'airtag' ? 'iPhone' : 'AirTag'
    const choices = conversation[topic].keywords
      .map(keyword => getProductChoices(keyword.toUpperCase() + ' versus ' + other))
      .find(products => products?.[0].topic === topic)
    assert.ok(choices, topic)
    assert.equal(pickProductChoice(choices[0].label.toLowerCase(), choices)?.topic, topic)
  }
})

test('historical replies include key facts at every mood', () => {
  const facts = [
    ['founding apple', [/1976/, /woz/i, /(?:ronald|ron) wayne/i]],
    ['birth', [/24 february 1955/i, /san francisco/i]],
    ['biological parents', [/joanne schieble/i, /jandali/i]],
    ['macintosh', [/1984/]],
    ['next', [/founded/i, /apple/i]],
    ['resignation', [/august 2011/i]],
    ['fired', [/1985/, /conflict|struggle/i]],
    ['death facts', [/5 october 2011/i, /56/]],
    ['world wide web', [/internet/i, /web/i, /network/i]],
    ['children', [/four children/i]],
    ['favorite product', [/mac/i, /iphone/i]],
    ['calligraphy', [/art of forming letters/i, /mac/i]],
    ['ipod', [/2001/]],
    ['ios', [/\biOS\b/, /\biPhone OS\b/, /2010/]],
    ['iphone launch', [/9 january 2007/i, /29 june 2007/i]],
    ['app store', [/2008/]]
  ]
  for (const [topic, expected] of facts) {
    for (const [mood, replies] of Object.entries(conversation[topic].moodReplies)) {
      for (const reply of replies) {
        for (const fact of expected) assert.match(reply, fact, `${topic} (${mood}): ${reply}`)
      }
    }
  }
})

test('chat selects mood replies and preserves existing fallbacks and handling', async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/chat', chatRoute)
  app.use('/api/mood', require('./routes/mood'))
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/chat`

  async function send(message, sessionId) {
    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, sessionId })
    })
    assert.equal(response.status, 200)
    const data = await response.json()
    assert.doesNotMatch(data.reply, /\(Mood: \d+\/100\)/)
    assert.equal(typeof data.mood, 'number')
    return data
  }

  function sessionAtMood(mood) {
    const sessionId = randomUUID()
    changeMood(mood - 50, sessionId)
    return sessionId
  }

  try {
    const iosQuestions = [
      'ios',
      'What is iOS?',
      'Tell me about iPhone OS',
      "How did you design the iPhone’s operating system?",
      'What was the iPhone operating system called?',
      'Why did Apple create iOS?',
      'What does iOS do on an iPhone?'
    ]
    for (const mood of [25, 50, 75]) {
      for (const question of iosQuestions) {
        const sessionId = sessionAtMood(mood)
        const answer = await send(question, sessionId)
        assert.equal(getLastTurn(sessionId).topic, 'ios', question)
        assert.ok(conversation.ios.moodReplies[getReplyTone(mood)].includes(answer.reply), question)
        assert.equal(answer.mood, mood + conversation.ios.mood, question)
        assert.equal(answer.followUp, followUps.ios.question, question)
        const accepted = await send('yes', sessionId)
        assert.equal(getLastTurn(sessionId).topic, 'iphone', question)
        assert.ok(conversation.iphone.moodReplies[getReplyTone(answer.mood)].includes(accepted.reply), question)
        assert.equal(accepted.mood, answer.mood, question)
      }
    }

    const appleQuestions = [
      ['IPHONE', 'iphone'],
      ['iphone', 'iphone'],
      ['IpHoNe', 'iphone'],
      ['IOS', 'ios'],
      ['What operating system did the original iPhone use?', 'ios'],
      ['Tell me about the iPhone software your team created', 'ios'],
      ['Was iPhone OS 3 part of your work?', 'ios'],
      ['What do you think of IOS 17 on the iPhone?', 'later ios'],
      ['Tell me about iOS27.3', 'later ios'],
      ['Did you get to see iOS 5 ship on iPhone 4S?', 'ios 5'],
      ['What made iMessage part of iOS 5?', 'imessage'],
      ['How did iPhone 3G improve on the first iPhone?', 'iphone 3g'],
      ['Why was iPhone3GS faster?', 'iphone 3gs'],
      ['Why did the iPhone 4 come with FaceTime?', 'facetime'],
      ['What changed with iPhone 4?', 'iphone 4'],
      ['What was new about iPAd2?', 'ipad 2'],
      ['Which new iPhone17 models were yours?', 'modern iphone'],
      ['What do you think of the iPhone Duo?', 'modern iphone'],
      ['Tell me about the iPhone 18 Pro Max', 'modern iphone'],
      ['Tell me about your first MacBook Pro', 'macbook pro'],
      ['What was the point of the Mac Mini?', 'mac mini'],
      ['Tell me about the Mac Pro workstation', 'mac pro'],
      ['How did the iBook use Apple AirPort?', 'airport networking'],
      ['Tell me about your iBook laptop', 'ibook laptop'],
      ['What was special about iPod Touch?', 'ipod touch'],
      ['Tell me about the iPod nano', 'ipod nano'],
      ['Why did the iPod Shuffle have no screen?', 'ipod shuffle'],
      ['Why did people buy the iPod classic?', 'ipod classic'],
      ['Why make a Safari browser?', 'safari'],
      ['Why did Apple develop the Keynote app?', 'iwork'],
      ['Why did you make GarageBand part of iLife?', 'ilife'],
      ['How did the Apple AirPort base station help?', 'airport networking'],
      ['Can you explain Time Machine on the Mac?', 'time machine'],
      ['Why make the AirPort Time Capsule?', 'time capsule'],
      ['What is Apple Xcode?', 'xcode'],
      ['How did the original iBooks store fit into the iPad?', 'ibooks'],
      ['Explain the original Apple AirPlay', 'airplay'],
      ['How did MagSafe on the MacBook Pro work?', 'magsafe'],
      ['What did Thunderbolt do for the original MacBook Pro?', 'thunderbolt'],
      ['Why did Apple change the Mac OS X name to macOS?', 'macos'],
      ['How is macOS 27 Golden Gate different?', 'macos'],
      ['Tell me about MacOS X Snow Leopard', 'mac os x'],
      ['Did you design tvOS for Apple TV?', 'tvos'],
      ['Does CarPlay work with the iPhone?', 'carplay'],
      ['What do you think of Apple One?', 'apple one'],
      ['What was the Apple One computer?', 'apple 1'],
      ['Did you build the Apple One with Woz?', 'apple 1'],
      ['Tell me about Apple I', 'apple 1'],
      ['What is Apple News+?', 'apple news'],
      ['Why did Apple make the Apple Card?', 'apple card'],
      ['How is Apple Cash meant to work in Wallet?', 'apple cash'],
      ['Tell me about the Apple Wallet app', 'apple wallet'],
      ['Does iCloud+ use the same service as iCloud?', 'icloud plus'],
      ['What is the Apple Find My app?', 'find my app'],
      ['Explain Find My iPhone through MobileMe', 'find my iphone'],
      ['Why make the Apple Health app for iPhone?', 'apple health app'],
      ['What did HomeKit change?', 'homekit'],
      ['What did the Apple Books app do?', 'apple books'],
      ['Tell me about the Apple Podcasts app', 'apple podcasts'],
      ['Did you design the iMac Pro?', 'imac pro'],
      ['What about the MacBook Neo?', 'later macbook'],
      ['What do you think about Studio Display XDR?', 'apple displays'],
      ['What do you think of MagSafe on iPhone 12?', 'iphone magsafe'],
      ['Why did Apple use a Lightning connector on the iPhone 5?', 'lightning connector'],
      ['How did AirPlay 2 work on the Apple TV?', 'airplay 2'],
      ['How does the Apple TV app differ from the box?', 'apple tv app'],
      ['How does SharePlay work in FaceTime?', 'facetime shareplay'],
      ['Did you make the Apple Games app?', 'apple games'],
      ['What is Apple Creator Studio?', 'apple creator studio'],
      ['Tell me what you think of Siri AI', 'siri ai'],
      ['What is Apple Invites?', 'apple invites'],
      ['Tell me about the iPod mini', 'ipod mini'],
      ['Why did you design the Power Mac G5?', 'power mac'],
      ['What made the PowerBook G4 special?', 'powerbook'],
      ['Tell me about Xserve', 'xserve'],
      ['Did you work on the original Apple Cinema Display?', 'apple cinema display'],
      ['When did the Mac first get AirDrop?', 'airdrop'],
      ['What did Game Center do on iOS?', 'game center'],
      ['Why did Apple buy Beats by Dre?', 'beats'],
      ['How does AirDrop on the iPhone work?', 'airdrop ios'],
      ['Tell me about Thunderbolt 5 on MacBook Pro', 'later thunderbolt'],
      ['What is Emergency SOS via satellite on the iPhone?', 'iphone satellite'],
      ['How do I use Screen Time on iPhone?', 'screen time'],
      ['How does iPhone Mirroring work on a Mac?', 'continuity'],
      ['Tell me about the A4 chip in the original iPad', 'apple a4'],
      ['What did the A5 chip change on iPad 2?', 'apple a5'],
      ['What operating system did the original Macintosh use?', 'classic mac os'],
      ['What operating system did the Mac use?', 'mac os x'],
      ['Did you make Final Cut Pro for Mac?', 'final cut pro'],
      ['How did you make Final Cut Pro for iPad?', 'final cut ipad'],
      ['Why did Logic Pro run on the Mac?', 'logic pro'],
      ['Did Logic Pro X exist in your time?', 'later logic pro'],
      ['How did Apple Aperture handle photography?', 'aperture']
    ]
    for (const [question, topic] of appleQuestions) {
      for (const mood of [25, 50, 75]) {
        const sessionId = sessionAtMood(mood)
        const answer = await send(question, sessionId)
        assert.equal(getLastTurn(sessionId).topic, topic, question)
        const entry = conversation[topic]
        assert.ok(entry.moodReplies[getReplyTone(mood)].includes(answer.reply), question)
        assert.equal(answer.mood, mood + entry.mood, question)
        assert.equal(answer.followUp, followUps[topic].question, question)
        if (followUps[topic].historicalRedirect) assert.match(answer.reply, afterHisLifetime, question)
      }
    }

    const comparisons = [
      ['IPHONE and IPAD and MACBOOK PRO', ['iPhone', 'iPad', 'MacBook Pro']],
      ['What are the differences between iPhone and iPad?', ['iPhone', 'iPad']],
      ['Which is better, iPad or iPhone?', ['iPad', 'iPhone']],
      ['Could you suggest which is better, iPhone or iPad?', ['iPhone', 'iPad']],
      ['MacBook Prro versus iPad', ['MacBook Pro', 'iPad']],
      ['Tell me about iPhone, iPad, MacBook Pro, and Apple Watch.', ['iPhone', 'iPad', 'MacBook Pro']],
      ['Compare Aipods and Apple Watxh', ['AirPods', 'Apple Watch']],
      ['iphnoe vs. iapd', ['iPhone', 'iPad']],
      ['Put Apple TV+ against Apple TV', ['Apple TV streaming service', 'Apple TV box']],
      ['Compare Apple fitnes plus and Apple Arcade', ['Apple Fitness+', 'Apple Arcade']],
      ['Which would you pick, AirPods Pro or AirPods?', ['AirPods Pro', 'AirPods']],
      ['How do iPhone 16 Pro and iPhone16 stack up?', ['iPhone 16 Pro', 'iPhone 16']],
      ['iPhone16promax / iPhone 16', ['iPhone 16 Pro Max', 'iPhone 16']],
      ['Which one is better, Apple Watch or Apple Watch Ultra?', ['Apple Watch', 'Apple Watch Ultra']],
      ['How is Apple Books different from iBooks?', ['Apple Books', 'iBooks']],
      ['How is Apple Music different from buying songs on iTunes?', ['Apple Music', 'iTunes']],
      ['How did Apple TV+ differ from the original Apple TV box?', ['Apple TV streaming service', 'Apple TV box']],
      ['How is iPadOS different from the iPad?', ['iPadOS', 'iPad']],
      ['How is iPadOS different from iOS?', ['iPadOS', 'iOS']],
      ['How is watchOS different from the iPhone’s software?', ['watchOS', 'iPhone']],
      ['M1 chip vs M2 chip', ['M1 chip', 'M2 chip']]
    ]
    for (const [question, labels] of comparisons) {
      for (const mood of [25, 50, 75]) {
        const sessionId = sessionAtMood(mood)
        const answer = await send(question, sessionId)
        assert.deepEqual(getLastTurn(sessionId).productChoices?.map(product => product.label), labels, question)
        assert.equal(answer.mood, mood, question)
        assert.equal(answer.followUp, undefined, question)
        const numberedLabels = labels.map((label, index) => `${index + 1}. ${label}`)
        assert.equal(answer.reply, 'We can talk about ' + new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(numberedLabels) + '. ' + {
          negative: 'Pick one to start with.',
          neutral: 'Which one should we talk about first?',
          positive: 'Which one would you like to start with?'
        }[getReplyTone(mood)], question)
      }
    }

    for (const [choice, topic] of [['IAPD', 'ipad'], ['seccond one', 'ipad'], ['last one', 'ipad'], ['the iPhone', 'iphone'], ['2', 'ipad']]) {
      const sessionId = sessionAtMood(50)
      await send('compare iPhone and iPad', sessionId)
      for (const clarification of ['yes', 'which one?', 'third one', '9']) {
        const response = await send(clarification, sessionId)
        assert.deepEqual(getLastTurn(sessionId).productChoices.map(product => product.label), ['iPhone', 'iPad'], clarification)
        assert.equal(response.mood, 50)
      }
      const answer = await send(choice, sessionId)
      assert.equal(getLastTurn(sessionId).topic, topic, choice)
      assert.equal(getLastTurn(sessionId).productChoices, undefined, choice)
      assert.ok(conversation[topic].moodReplies.neutral.includes(answer.reply), choice)
      assert.equal(answer.followUp, followUps[topic].question, choice)
      assert.equal(answer.mood, 50, choice)
    }

    for (const mood of [25, 50, 75]) {
      const sessionId = sessionAtMood(mood)
      for (const number of ['2', '123', '1955']) {
        const response = await send(number, sessionId)
        assert.equal(response.mood, mood)
        assert.equal(response.reply, 'Give me a topic or ask me a question.')
        assert.equal(getLastTurn(sessionId).topic, undefined)
      }
      await send('Compare Macintosh, iPhone and iPad.', sessionId)
      assert.equal((await send('2', sessionId)).mood, mood)
      assert.equal(getLastTurn(sessionId).topic, 'iphone')
      assert.equal(getLastTurn(sessionId).productChoices, undefined)
      const clarification = await send('2', sessionId)
      assert.equal(clarification.mood, mood)
      assert.equal(clarification.followUp, followUps.iphone.question)
      assert.equal(clarification.reply, 'Please answer yes or no.')
      await send('yes', sessionId)
      assert.equal(getLastTurn(sessionId).topic, followUps.iphone.next)
      await send('Tell me about the iPhone 4.', sessionId)
      assert.equal(getLastTurn(sessionId).topic, 'iphone 4')
    }

    const deviceChoices = sessionAtMood(50)
    const anotherSession = sessionAtMood(50)
    await send('iPhone 16, iPhone 17 and MacBook Pro', deviceChoices)
    await send('Apple TV+ vs. iPadOS', anotherSession)
    const ambiguous = await send('iPhone', deviceChoices)
    assert.match(ambiguous.reply, /1\. iPhone 16, 2\. iPhone 17 or 3\. MacBook Pro/)
    await send('iPhone 17', deviceChoices)
    assert.equal(getLastTurn(deviceChoices).topic, 'modern iphone')
    await send('the second one', anotherSession)
    assert.equal(getLastTurn(anotherSession).topic, 'ipados')

    const displayNames = sessionAtMood(50)
    await send('Apple TV+ versus Apple TV', displayNames)
    await send('Apple TV box', displayNames)
    assert.equal(getLastTurn(displayNames).topic, 'apple tv')

    for (const [question, topic] of [
      ['IPHONE or iphone', 'iphone'],
      ['Does Apple Pencil pair with iPad Pro?', 'apple pencil'],
      ['Tell me about the iPhone and how to use it', 'iphone'],
      ['Tell me about M1 motorway and road signs', null],
      ['MacBook Prro', 'macbook pro'],
      ['What about Appel Watxh?', 'apple watch'],
      ['APPLEWATCHULTRA', 'apple watch'],
      ['Apple TV streeming app', 'apple tv app']
    ]) {
      const sessionId = sessionAtMood(50)
      await send(question, sessionId)
      assert.equal(getLastTurn(sessionId).productChoices, undefined, question)
      assert.equal(getLastTurn(sessionId).topic, topic, question)
    }

    // iPadOS redirects to the original iPad in every mood.
    for (const startingMood of [25, 50, 75]) {
      for (const question of ['iPadOS', 'What is iPadOS?', 'Tell me about iPad OS', 'What is iPadOS used for on my iPad?']) {
        const sessionId = sessionAtMood(startingMood)
        const answer = await send(question, sessionId)
        assert.ok(conversation.ipados.moodReplies[getReplyTone(startingMood)].includes(answer.reply), question)
        assert.match(answer.reply, afterHisLifetime)
        assert.equal(answer.mood, startingMood + conversation.ipados.mood)
        assert.equal(answer.followUp, followUps.ipados.question)
        const accepted = await send('yes', sessionId)
        assert.ok(conversation.ipad.moodReplies[getReplyTone(answer.mood)].includes(accepted.reply))
        assert.equal(accepted.mood, answer.mood)
      }
      const original = await send('Tell me about the original iPad', sessionAtMood(startingMood))
      assert.ok(conversation.ipad.moodReplies[getReplyTone(startingMood)].includes(original.reply))
    }

    const modernQuestions = [
      ['Why did Apple make the Apple Watch when people already had an iPhone?', 'apple watch'],
      ['What does watchOS do on the Apple Watch?', 'watchos'],
      ['What do AirPods Pro do when paired with an iPhone?', 'airpods'],
      ['Can you explain how Apple Vision Pro works?', 'vision pro'],
      ['How does visionOS display an app window?', 'visionos'],
      ['Why did Apple move the Mac from Intel to M1 chips?', 'apple silicon'],
      ['What does Apple Intelligence do on the Mac?', 'apple intelligence'],
      ['How does Apple Pay work on an iPhone?', 'apple pay'],
      ['When did Apple Music let you stream songs?', 'apple music'],
      ['How does Touch ID work on iPhone SE?', 'touch id'],
      ['What is Face ID on iPhone X?', 'face id'],
      ['Why did Apple introduce the Apple Pencil for iPad Pro?', 'apple pencil'],
      ['When did Apple introduce the iPad Pro?', 'ipad pro'],
      ['Can an AirTag help me find my keys?', 'airtag'],
      ['Why put Siri in the HomePod?', 'homepod'],
      ['What shows can I watch on Apple TV+?', 'apple tv plus'],
      ['What do you get with an Apple Arcade subscription?', 'apple arcade'],
      ['How does Fitness+ work with Apple Watch?', 'apple fitness plus'],
      ['When did the first iPhone get Apple Maps?', 'apple maps'],
      ['Why did Apple introduce the Swift programming language?', 'swift programming'],
      ['What is the Dynamic Island on the iPhone 14 Pro?', 'dynamic island'],
      ['Were you involved when Apple launched the iPhone 5?', 'modern iphone'],
      ['Why did Apple put USB‑C on the iPhone 15?', 'iphone usb c'],
      ['Tell me about iPhone 4S', 'iphone 4s'],
      ['Did you ever use the iPad mini?', 'later ipad'],
      ['What is different about the iPad Air?', 'later ipad'],
      ['What can the Apple TV 4K do?', 'later apple tv'],
      ['What do you think of the Mac Studio?', 'mac studio'],
      ['When did iCloud launch?', 'icloud']
    ]
    for (const [question, topic] of modernQuestions) {
      for (const mood of [25, 50, 75]) {
        const sessionId = sessionAtMood(mood)
        const answer = await send(question, sessionId)
        assert.ok(conversation[topic].moodReplies[getReplyTone(mood)].includes(answer.reply),
          [question, mood, answer.reply].join(' | '))
        assert.match(answer.reply, afterHisLifetime)
        assert.equal(answer.mood, mood + conversation[topic].mood)
        assert.equal(answer.followUp, followUps[topic].question)
        const why = await send('why?', sessionId)
        assert.ok(why.reply.endsWith(followUps[topic].question), why.reply)
        assert.equal(why.mood, answer.mood)
        const accepted = await send('yes', sessionId)
        const linked = conversation[followUps[topic].next]
        assert.ok(linked.moodReplies[getReplyTone(answer.mood)].includes(accepted.reply), question)
        assert.equal(accepted.mood, answer.mood)
      }
    }

    // A named feature can be more specific than the longer device name.
    const overlappingNames = [
      ['What does Fitness+ do with an Apple Watch?', 'apple fitness plus'],
      ['How does USB-C work on an iPhone 15?', 'iphone usb c'],
      ['Did you design the MacBook Air M2?', 'apple silicon'],
      ['What was your role in the M1 Mac transition?', 'apple silicon'],
      ['What did watchOS add to the Apple Watch?', 'watchos'],
      ['Tell me about iPadOS running on iPad', 'ipados'],
      ['How is Android different from iOS?', 'android'],
      ['What about iOS Maps?', 'apple maps'],
      ['What about Swift for iOS?', 'swift programming'],
      ['What does visionOS do on Vision Pro?', 'visionos'],
      ['Can I use Face ID to unlock an iPhone 15 Pro?', 'face id'],
      ['How does Touch ID work on the iPhone SE?', 'touch id'],
      ['How does Apple Pay work with an Apple Watch?', 'apple pay'],
      ['Can I watch Apple TV+ on Apple TV 4K?', 'apple tv plus'],
      ['Can I use Face ID on an iPad Pro?', 'face id'],
      ['Can an AirTag work with an iPhone 15?', 'airtag'],
      ['How do I connect AirPods to my iPhone 15?', 'airpods'],
      ['What is the M-series?', 'apple silicon'],
      ['What is the M4 Pro?', 'apple silicon'],
      ['Tell me about the MacBook Air from 2008', 'macbook air'],
      ['How did you design the first Macintosh?', 'macintosh'],
      ['How does Apple Maps show traffic on the M1 motorway?', 'apple maps']
    ]
    for (const model of ['M1', 'M2', 'M3', 'M4', 'M5']) {
      overlappingNames.push([model, 'apple silicon'])
    }
    for (const [question, topic] of overlappingNames) {
      for (const mood of [25, 50, 75]) {
        const sessionId = sessionAtMood(mood)
        const data = await send(question, sessionId)
        assert.equal(getLastTurn(sessionId).topic, topic, question)
        assert.ok(conversation[topic].moodReplies[getReplyTone(mood)].includes(data.reply), question)
        assert.equal(data.followUp, followUps[topic].question, question)
      }
    }

    for (const question of [
      'Do you know the M1 motorway?',
      'What did the M5 motorway connect?',
      'Where is the junction for the M4?',
      'Tell me about the BMW M Series'
    ]) {
      const sessionId = sessionAtMood(50)
      const answer = await send(question, sessionId)
      assert.equal(getLastTurn(sessionId).topic, null, question)
      assert.equal(answer.followUp, undefined, question)
      assert.equal(answer.mood, 45, question)
    }

    // Rephrasing or repeating a later product question keeps its related historical offer.
    for (const [topic, target] of Object.entries(historicalRedirectTargets)) {
      const question = conversation[topic].keywords[0]
      for (const startingMood of [25, 50, 75]) {
        for (const secondQuestion of ['Tell me about ' + question, question]) {
          const sessionId = sessionAtMood(startingMood)
          const first = await send(question, sessionId)
          assert.equal(first.followUp, followUps[topic].question, topic)

          const second = await send(secondQuestion, sessionId)
          const description = [topic, startingMood, secondQuestion].join(' | ')
          assert.ok(conversation[topic].moodReplies[getReplyTone(first.mood)].includes(second.reply), description)
          assert.equal(second.followUp, first.followUp, description)
          const moodChange = secondQuestion === question ? -5 : conversation[topic].mood
          assert.equal(second.mood, first.mood + moodChange, description)

          const accepted = await send('yes', sessionId)
          assert.ok(conversation[target].moodReplies[getReplyTone(second.mood)].includes(accepted.reply), description)
          assert.equal(accepted.mood, second.mood, description)
        }
      }
    }

    for (const [question, topic] of [
      ['Tell me about the original Apple TV', 'apple tv'],
      ['What is the Apple TV subscription?', 'apple tv plus'],
      ['When did you announce the first iPhone?', 'iphone launch'],
      ['Tell me about Siri', 'siri'],
      ['What did iTunes do?', 'itunes'],
      ['Can you tell me about artificial intelligence?', 'artificial intelligence'],
      ['Any news about a secret product from Apple?', 'unannounced products']
    ]) {
      const answer = await send(question, sessionAtMood(50))
      assert.ok(conversation[topic].moodReplies.neutral.includes(answer.reply),
        [question, topic, answer.reply].join(' | '))
    }

    for (const [question, topic, correction] of [
      ['What do you think of aipods?', 'airpods', 'airpods'],
      ['How does watchso work?', 'watchos', 'watchos'],
      ['Tell me about apple hompeod', 'homepod', 'homepod']
    ]) {
      const answer = await send(question, sessionAtMood(50))
      assert.ok(answer.reply.includes('"' + correction + '"'), [question, answer.reply].join(' | '))
      assert.ok(conversation[topic].moodReplies.neutral.some(reply => answer.reply.endsWith(reply)), question)
      assert.equal(answer.followUp, followUps[topic].question)
    }

    // Conversational corrections follow the same session rules as exact replies.
    for (const mood of [25, 50, 75]) {
      const macMenu = sessionAtMood(mood)
      const greeting = await send('hi', macMenu)
      const suggested = await send('wich one', macMenu)
      assert.equal(suggested.mood, greeting.mood)
      assert.equal(getLastTurn(macMenu).offeredTopic, 'macintosh')
      const mac = await send('yess', macMenu)
      assert.equal(getLastTurn(macMenu).topic, 'macintosh')
      assert.equal(mac.mood, suggested.mood)

      const greetingMenu = sessionAtMood(mood)
      const greetingTwo = await send('hi', greetingMenu)
      const appleChoice = await send('seccond one', greetingMenu)
      assert.equal(getLastTurn(greetingMenu).topic, 'apple')
      assert.equal(appleChoice.mood, greetingTwo.mood)

      const fallbackMenu = sessionAtMood(mood)
      const fallback = await send('zzzzzzzzzzzz', fallbackMenu)
      const iphoneChoice = await send('optoin two', fallbackMenu)
      assert.equal(getLastTurn(fallbackMenu).topic, 'iphone')
      assert.equal(iphoneChoice.mood, fallback.mood)

      const first = sessionAtMood(mood)
      const second = sessionAtMood(mood)
      const [airpods, pixar] = await Promise.all([send('AirPods', first), send('Pixar', second)])
      const confused = await send('i dont undestand', first)
      assert.ok(shortReplies.confused[getReplyTone(airpods.mood)].includes(confused.reply))
      assert.equal(confused.followUp, airpods.followUp)
      assert.equal(confused.mood, airpods.mood)
      const uncertain = await send('nore', first)
      assert.ok(shortReplies.confused[getReplyTone(airpods.mood)].includes(uncertain.reply))
      assert.equal(uncertain.followUp, airpods.followUp)
      assert.equal(uncertain.mood, airpods.mood)

      // An unclear, very short input never accepts or rejects an outstanding offer.
      const unknown = await send('np', first)
      assert.equal(unknown.followUp, airpods.followUp)
      assert.equal(getLastTurn(first).offeredTopic, 'ipod')
      const warning = await send('@', second)
      assert.equal(warning.mood, pixar.mood)
      const resumed = await send('sorry for the delya', second)
      assert.ok(shortReplies.resume[getReplyTone(pixar.mood)].includes(resumed.reply))
      assert.equal(getLastTurn(second).offeredTopic, 'toy story')
      assert.equal(resumed.mood, pixar.mood)
      const [ipod, toyStory] = await Promise.all([send('tell me mor', first), send('yess', second)])
      assert.equal(getLastTurn(first).topic, 'ipod')
      assert.equal(getLastTurn(second).topic, 'toy story')
      assert.equal(ipod.mood, unknown.mood)
      assert.equal(toyStory.mood, pixar.mood)

      const declined = sessionAtMood(mood)
      const offer = await send('AirPods', declined)
      const no = await send('nno', declined)
      assert.ok(shortReplies.no[getReplyTone(offer.mood)].includes(no.reply))
      assert.equal(no.mood, offer.mood)
      assert.equal(getLastTurn(declined).offeredTopic, undefined)
      const noOffer = await send('yess', declined)
      assert.ok(shortReplies.yes[getReplyTone(offer.mood)].includes(noOffer.reply))
      assert.equal(getLastTurn(declined).topic, undefined)

      const politeDecline = sessionAtMood(mood)
      const politeOffer = await send('AirPods', politeDecline)
      const noThanks = await send('no thankss', politeDecline)
      assert.ok(shortReplies.no[getReplyTone(politeOffer.mood)].includes(noThanks.reply))
      assert.equal(getLastTurn(politeDecline).offeredTopic, undefined)
      assert.equal(noThanks.mood, politeOffer.mood)

      const question = sessionAtMood(mood)
      await send('AirPods', question)
      const pixarQuestion = await send('yess, but tell me about Pixar', question)
      assert.equal(getLastTurn(question).topic, 'pixar')
      assert.equal(pixarQuestion.followUp, followUps.pixar.question)

      const misspelledTopic = sessionAtMood(mood)
      const factual = await send('Tell me about Pixr', misspelledTopic)
      assert.equal(getLastTurn(misspelledTopic).topic, 'pixar')
      assert.match(factual.reply, /"pixar"/)

      const ideaSession = sessionAtMood(mood)
      const idea = await send('Give me an app idea', ideaSession)
      const ideaArea = getLastTurn(ideaSession).ideaArea
      assert.ok(ideaArea)
      const another = await send('anothr one', ideaSession)
      assert.equal(getLastTurn(ideaSession).ideaArea, ideaArea)
      assert.notEqual(another.reply.replace(/^[^:]+:\s*/, ''), idea.reply.replace(/^[^:]+:\s*/, ''))
    }

    // Steve initiates a follow-up after an ordinary answer, and "yes" accepts it.
    for (const initialMood of [25, 50, 75]) {
      const appleSession = sessionAtMood(initialMood)
      const apple = await send('Tell me about Apple', appleSession)
      assert.ok(conversation.apple.moodReplies[getReplyTone(initialMood)].includes(apple.reply))
      assert.equal(apple.followUp, 'Want to hear how Apple started?')

      const pixarSession = sessionAtMood(initialMood)
      const pixar = await send('Tell me about Pixar', pixarSession)
      assert.equal(pixar.followUp, 'Want to hear about Toy Story?')

      const warning = await send('@', appleSession)
      assert.equal(warning.followUp, undefined)
      const accepted = await send('yes', appleSession)
      assert.ok(conversation['founding apple'].moodReplies[getReplyTone(apple.mood)].includes(accepted.reply))
      assert.equal(accepted.followUp, 'Want to hear about our first big order at the Byte Shop?')
      assert.equal(accepted.mood, apple.mood)

      const otherAccepted = await send('yes', pixarSession)
      assert.ok(conversation['toy story'].moodReplies[getReplyTone(pixar.mood)].includes(otherAccepted.reply))
    }

    // The user can decline the offer or ask about something else at any time.
    const noSession = sessionAtMood(50)
    await send('apple', noSession)
    const declinedOffer = await send('no', noSession)
    assert.equal(declinedOffer.followUp, undefined)
    assert.ok(shortReplies.no.neutral.includes(declinedOffer.reply))
    const afterDecline = await send('yes', noSession)
    assert.ok(shortReplies.yes.neutral.includes(afterDecline.reply))

    const topicSwitch = sessionAtMood(50)
    await send('apple', topicSwitch)
    const anotherTopic = await send('How did the iPhone work?', topicSwitch)
    assert.equal(anotherTopic.followUp, 'Want to know how multi-touch works?')
    const afterSwitch = await send('yes', topicSwitch)
    assert.ok(conversation.multitouch.moodReplies[getReplyTone(anotherTopic.mood)].includes(afterSwitch.reply))

    // Other factual subjects use an open question. Avoid extra questions on goodbyes,
    // unknown inputs, existing questions and repeated messages.
    const general = sessionAtMood(50)
    const birth = await send('When were you born?', general)
    if (!birth.reply.includes('?')) assert.match(birth.followUp, /\?$/)
    const repeatedBirth = await send('When were you born?', general)
    assert.equal(repeatedBirth.followUp, undefined)
    assert.equal((await send('goodbye', sessionAtMood(50))).followUp, undefined)
    assert.equal((await send('zzzzzzzzzzzz', sessionAtMood(50))).followUp, undefined)
    assert.equal((await send('bye', general)).followUp, undefined)

    // Greetings must work alone and yield to a topic in a longer question.
    const greetingCases = [
      ['whatsup', 'greeting'],
      ['WHATSUP!', 'greeting'],
      ['howdy', 'greeting'],
      ['what\u2019s up?', 'greeting'],
      ["what's   up", 'greeting'],
      ["What's up with Pixar?", 'pixar'],
      ['What\u2019s up with Pixar?', 'pixar'],
      ['whatsup with Apple?', 'apple'],
      ['Good morning, tell me about the iPhone', 'iphone'],
      ['iphone, good morning', 'iphone'],
      ['howdy, who are you?', 'identity'],
      ["what's up, why are you famous?", 'recognition']
    ]
    for (const mood of [49, 50, 60]) {
      for (const [message, topic] of greetingCases) {
        const data = await send(message, sessionAtMood(mood))
        assert.ok(conversation[topic].moodReplies[getReplyTone(mood)].includes(data.reply),
          message + ': ' + data.reply)
        assert.equal(data.mood, Math.max(0, Math.min(100, mood + conversation[topic].mood)))
      }
    }

    // A user who asks which subject to pick should receive an answerable suggestion.
    for (const startingMood of [25, 50, 75]) {
      const undecidedSession = sessionAtMood(startingMood)
      const greeting = await send('hi', undecidedSession)
      assert.match(greeting.reply, /the Macintosh, Apple or design/)
      const recommendation = await send('Which one?', undecidedSession)
      assert.match(recommendation.reply, /Macintosh/)
      assert.equal(recommendation.mood, greeting.mood)
      const chosen = await send('yes', undecidedSession)
      assert.ok(conversation.macintosh.moodReplies[getReplyTone(greeting.mood)].includes(chosen.reply))
      assert.equal(chosen.mood, greeting.mood)

      const choicesSession = sessionAtMood(startingMood)
      const menu = await send('hi', choicesSession)
      const secondChoice = await send('the second one', choicesSession)
      assert.ok(conversation.apple.moodReplies[getReplyTone(menu.mood)].includes(secondChoice.reply))
      assert.equal(secondChoice.mood, menu.mood)

      await send('@', choicesSession)
      const stillHere = await send("I'm still here", choicesSession)
      assert.equal(stillHere.mood, menu.mood)
      const resumedChoice = await send('yes', choicesSession)
      assert.ok(conversation['founding apple'].moodReplies[getReplyTone(menu.mood)].includes(resumedChoice.reply))

      const fallbackMenu = sessionAtMood(startingMood)
      const unknown = await send('zzzzzzzzzzzzzzzz', fallbackMenu)
      const firstPick = await send('which one?', fallbackMenu)
      assert.match(firstPick.reply, /Apple/)
      assert.equal(firstPick.mood, unknown.mood)
      const afterFallback = await send('yes', fallbackMenu)
      assert.ok(conversation.apple.moodReplies[getReplyTone(unknown.mood)].includes(afterFallback.reply))
      const secondFallbackMenu = sessionAtMood(startingMood)
      const anotherUnknown = await send('zzzzzzzzzzzzzzzz', secondFallbackMenu)
      const secondPick = await send('option two', secondFallbackMenu)
      assert.ok(conversation.iphone.moodReplies[getReplyTone(anotherUnknown.mood)].includes(secondPick.reply))
    }

    // The two sessions can have different offers, even with an inactivity warning in between.
    const first = sessionAtMood(49)
    const second = sessionAtMood(60)
    const suggestion = await send('I don’t know.', first)
    assert.match(suggestion.reply, /Macintosh/)
    await send('Tell me about Pixar', second)
    assert.match((await send("That’s interesting!", second)).reply, /Toy Story/)
    await send('@', first)
    const accepted = await send('YES, Steve!', first)
    assert.ok(conversation.macintosh.moodReplies.negative.includes(accepted.reply))
    assert.equal(accepted.mood, 49)
    assert.match((await send('Why?', first)).reply, /trash/i)
    assert.match((await send('Go on', second)).reply, /Toy Story/i)

    const declined = sessionAtMood(50)
    await send('idk', declined)
    const refusal = await send('No.', declined)
    assert.ok(shortReplies.no.neutral.includes(refusal.reply))
    assert.equal(refusal.mood, 50)
    const again = await send('no', declined)
    assert.equal(again.mood, 50)
    assert.notEqual(again.reply, refusal.reply)
    const answerAfterDecline = await send('yes', declined)
    assert.ok(shortReplies.yes.neutral.includes(answerAfterDecline.reply))
    assert.equal(answerAfterDecline.followUp, undefined)
    await send('idk', declined)
    const switched = await send('No, tell me about the iPhone', declined)
    assert.ok(conversation.iphone.moodReplies.neutral.includes(switched.reply))
    assert.match((await send('Really?', declined)).reply, /keyboard/i)

    // Follow a plausible conversation using one session and its changing mood.
    const conversationSession = sessionAtMood(50)
    let conversationMood = 50
    const journey = [
      ['hello', 'greeting'],
      ['who are you', 'identity'],
      ['what makes you popular', 'recognition'],
      ['who founded apple', 'founding apple'],
      ['why did you start next after leaving apple', 'next'],
      ['where did you grow up', 'childhood'],
      ['what is your favourite meal', 'sushi'],
      ['what does gui mean', 'xerox parc']
    ]
    for (const [message, topic] of journey) {
      const answer = await send(message, conversationSession)
      const tone = getReplyTone(conversationMood)
      assert.ok(conversation[topic].moodReplies[tone].includes(answer.reply), `${message}: ${answer.reply}`)
      conversationMood = Math.max(0, Math.min(100, conversationMood + conversation[topic].mood))
      assert.equal(answer.mood, conversationMood, `${message}: session mood`)
    }

    // Rephrasing can continue the conversation; punctuation alone cannot.
    const repeatJourney = sessionAtMood(50)
    await send('why are you famous', repeatJourney)
    const punctuationRepeat = await send('  Why are you famous?  ', repeatJourney)
    assert.equal(punctuationRepeat.mood, 50 + conversation.recognition.mood - 5)
    assert.match(punctuationRepeat.reply, /we (?:just|covered|discussed)/i)
    const differentQuestion = await send('what makes you popular', repeatJourney)
    assert.ok(conversation.recognition.moodReplies.negative.includes(differentQuestion.reply))
    assert.equal(differentQuestion.mood, 50 + conversation.recognition.mood - 5 + conversation.recognition.mood)

    // Unrelated questions should get guidance and not block a later question.
    const recoverySession = sessionAtMood(50)
    for (const message of ['what is the weather today', 'where can i buy bread']) {
      const unknown = await send(message, recoverySession)
      assert.match(unknown.reply, /Apple, the iPhone or design/)
    }
    const afterRecovery = await send('what is the difference between the internet and the web', recoverySession)
    assert.ok(conversation['world wide web'].moodReplies.negative.includes(afterRecovery.reply))

    // A range of everyday questions should reach the intended topic at every mood.
    const commonQuestions = [
      ['who are you', 'identity'],
      ['why are you famous', 'recognition'],
      ['when were you born', 'birth'],
      ['were you adopted', 'adoption'],
      ['who was your father', 'paul jobs'],
      ['where did you grow up', 'childhood'],
      ['who was your wife', 'laurene'],
      ['how many children did you have', 'children'],
      ['what was your favourite meal', 'sushi'],
      ['who was steve wozniak', 'wozniak'],
      ['how did you meet wozniak', 'meeting wozniak'],
      ['who founded apple', 'founding apple'],
      ['why did you name the company apple', 'apple name'],
      ['why did you leave apple', 'fired'],
      ['why did you start next after leaving apple', 'next'],
      ['how did you return to apple', 'coming back'],
      ['when was the ipod released', 'ipod'],
      ['when was the iphone introduced', 'iphone launch'],
      ['give me an idea of when the iphone was released', 'iphone launch'],
      ['when did the app store launch', 'app store'],
      ['what is the difference between the internet and the web', 'world wide web'],
      ['what is calligraphy', 'calligraphy'],
      ['why were you rude', 'temper'],
      ['what is your leadership style', 'management'],
      ['what makes good design', 'design'],
      ['how old was steve jobs when he died', 'death facts']
    ]
    for (const [question, topic] of commonQuestions) {
      for (const mood of [25, 50, 75]) {
        const answer = await send(question, sessionAtMood(mood))
        assert.ok(conversation[topic].moodReplies[getReplyTone(mood)].includes(answer.reply),
          `${question}, mood ${mood}: ${answer.reply}`)
      }
    }

    // Check that every keyword reaches its topic. A year needs context when sent on its own.
    for (const [topic, entry] of Object.entries(conversation)) {
      if (topic === 'no-response' || topic === 'double-no-response' || topic === 'insult') continue
      for (const keyword of entry.keywords) {
        const input = /^\d+$/.test(keyword) ? `Tell me about ${keyword}.` : keyword
        const data = await send(input, sessionAtMood(50))
        const reply = data.reply
        assert.ok(entry.moodReplies.neutral.includes(reply), `Keyword ${JSON.stringify(keyword)} should select ${topic}; got ${JSON.stringify(reply)}`)
      }
      // Check every topic's response group and mood update at both boundaries.
      const keyword = entry.keywords[0]
      const mixedCase = Array.from(keyword, (letter, index) => index % 2 ? letter : letter.toUpperCase()).join('')
      for (const [mood, tone, input] of [[49, 'negative', keyword.toUpperCase()], [50, 'neutral', keyword], [60, 'positive', mixedCase]]) {
        const sessionId = sessionAtMood(mood)
        const data = await send(input, sessionId)
        const reply = data.reply
        assert.ok(entry.moodReplies[tone].includes(reply), `${topic}, mood ${mood}: ${reply}`)
        assert.equal(data.mood, Math.max(0, Math.min(100, mood + entry.mood)), `${topic}: updated mood`)
        const linked = followUps[topic]
        if (linked) {
          assert.equal(data.followUp, linked.question, `${topic}: question`)
          const accepted = await send('yes', sessionId)
          assert.ok(conversation[linked.next].moodReplies[getReplyTone(data.mood)].includes(accepted.reply),
            `${topic}: accepted offer for ${linked.next}`)
          assert.equal(accepted.mood, data.mood)
        }
      }
    }

    const naturalQuestions = [
      ['Can you tell me who founded Apple?', 'founding apple'],
      ['How did Apple start as a company?', 'founding apple'],
      ['Why did Steve leave Apple in 1985?', 'fired'],
      ['Who replaced you as CEO after that?', 'tim cook'],
      ['When was the iPhone introduced to the public?', 'iphone launch'],
      ['When did the App Store launch for customers?', 'app store'],
      ['What makes good design for people?', 'design'],
      ['How can I test an early concept with users?', 'prototype'],
      ['What should a product leave out at launch?', 'product tradeoffs'],
      ['Who created the company Apple?', 'founding apple'],
      ['What caused Jobs to leave Apple?', 'fired'],
      ['Why did Apple fire you?', 'fired'],
      ['When did you resign as Apple CEO?', 'resignation'],
      ['When did Apple reveal the iPhone?', 'iphone launch'],
      ['When did you first show the iPhone?', 'iphone launch'],
      ['What was the idea for the iPhone?', 'iphone'],
      ['What do you think about this concept?', 'idea feedback'],
      ['How did you meet Steve Wozniak?', 'meeting wozniak'],
      ['When did Steve meet Woz?', 'meeting wozniak'],
      ['What did Steve Wozniak build?', 'wozniak'],
      ['How can I validate my product?', 'prototype'],
      ['Who invented the web?', 'world wide web'],
      ['What inspired you to design the Macintosh?', 'macintosh'],
      ['When was the iPod released?', 'ipod'],
      ['What did you learn at Xerox PARC?', 'xerox parc'],
      ['Did Steve Jobs invent the internet?', 'internet origins'],
      ['Who created the internet?', 'internet origins'],
      ['Who invented the World Wide Web?', 'world wide web']
    ]
    for (const [question, topic] of naturalQuestions) {
      const data = await send(question, sessionAtMood(50))
      const reply = data.reply
      assert.ok(conversation[topic].moodReplies.neutral.includes(reply), `${question}: ${reply}`)
    }

    // Longer paraphrases need several related clues, not just a single word.
    const scoredQuestions = [
      ['Many people still remember your work. Why is that?', 'recognition'],
      ['Why do people around the world remember your work?', 'recognition'],
      ['Can you explain how the Apple company began?', 'founding apple'],
      ['Tell me about the origins of the Apple business', 'founding apple'],
      ['When did the original iPhone first appear to the public?', 'iphone launch'],
      ['Tell me when the first iPhone was available to customers', 'iphone launch'],
      ['How did your friendship with Woz begin?', 'meeting wozniak'],
      ['Can people try my product early?', 'prototype'],
      ['How did you get back to Apple?', 'coming back'],
      ['Why did you go back to Apple after you left?', 'coming back'],
      ['How did you get back to Apple after leaving the company?', 'coming back'],
      ['Why did you leave Reed College?', 'dropping out'],
      ['Why did you quit university before graduating?', 'dropping out'],
      ['Why did you name the company Apple?', 'apple name'],
      ['How did the business get called Apple?', 'apple name'],
      ['Where did you grow up?', 'childhood'],
      ['How were you raised when you were young?', 'childhood'],
      ['Why did you purchase Pixar?', 'buying pixar'],
      ['When did you acquire Pixar?', 'buying pixar'],
      ['Why did you start NeXT after leaving Apple?', 'next'],
      ['Why did you create the company called NeXT after Apple?', 'next'],
      ['How can we make a product accessible to blind people?', 'accessible product design'],
      ['Why should an app work with a screen reader?', 'accessible product design'],
      ['What do you think about accessibility in the iPhone?', 'accessible product design'],
      ['How old was Steve Jobs when he died?', 'death facts'],
      ['When did you pass away?', 'death facts']
    ]
    for (const [question, topic] of scoredQuestions) {
      const data = await send(question, sessionAtMood(50))
      const reply = data.reply
      assert.ok(conversation[topic].moodReplies.neutral.includes(reply), `${question}: ${reply}`)
    }

    // Similar meanings should work in different words, while specific topics stay specific.
    for (const question of [
      'why are you famous', 'what makes you popular', 'why do people know you',
      'how did steve jobs become well known', 'why is he recognised around the world',
      'what did you accomplish', 'what are your contributions', 'why are you celebrated',
      'what did you invent', 'what did steve jobs create', 'what did you contribute to apple',
      'how did steve jobs influence technology', 'how did you change the world of computing'
    ]) {
      const data = await send(question, sessionAtMood(50))
      const reply = data.reply
      assert.ok(conversation.recognition.moodReplies.neutral.includes(reply), `${question}: ${reply}`)
    }
    const productQuestion = await send('why is the iphone famous', sessionAtMood(50))
    assert.ok(conversation.iphone.moodReplies.neutral.some(reply => productQuestion.reply.includes(reply)))
    const otherPerson = await send('what makes tim cook famous', sessionAtMood(50))
    assert.ok(conversation['tim cook'].moodReplies.neutral.some(reply => otherPerson.reply.includes(reply)))
    const specificContribution = await send('what did you contribute to the apple lisa', sessionAtMood(50))
    assert.ok(conversation['lisa computer'].moodReplies.neutral.some(reply => specificContribution.reply.includes(reply)))
    const unrelatedCompanyQuestion = await send('how did apple influence technology', sessionAtMood(50))
    assert.ok(conversation.apple.moodReplies.neutral.some(reply => unrelatedCompanyQuestion.reply.includes(reply)))
    const wozOverview = await send('why is steve wozniak famous', sessionAtMood(50))
    assert.ok(conversation.wozniak.moodReplies.neutral.some(reply => wozOverview.reply.includes(reply)))
    const iphoneOverview = await send('show me the iphone', sessionAtMood(50))
    assert.ok(conversation.iphone.moodReplies.neutral.some(reply => iphoneOverview.reply.includes(reply)))
    const iphoneCost = await send('why was the first iphone expensive', sessionAtMood(50))
    assert.ok(conversation.iphone.moodReplies.neutral.some(reply => iphoneCost.reply.includes(reply)))
    for (const mood of [25, 50, 75]) {
      for (const question of ['what is your favourite food', 'what is your favorite meal', 'which dish do you like best']) {
        const food = await send(question, sessionAtMood(mood))
        assert.match(food.reply, /sushi/i)
        assert.equal(food.mood, mood + conversation.sushi.mood)
      }
      const childhood = await send('where did you grow up', sessionAtMood(mood))
      assert.match(childhood.reply, /mountain view/i)
      assert.match(childhood.reply, /los altos/i)
      for (const question of ['what is a graphical user interface', 'what does gui mean']) {
        const gui = await send(question, sessionAtMood(mood))
        assert.match(gui.reply, /graphical user interface/i)
        assert.match(gui.reply, /windows and icons/i)
        assert.match(gui.reply, /xerox parc/i)
      }
      for (const [question, year] of [
        ['who founded apple', '1976'],
        ['when was the ipod released', '2001'],
        ['when was the iphone introduced', '2007'],
        ['when did the app store launch', '2008']
      ]) {
        const answer = await send(question, sessionAtMood(mood))
        assert.ok(answer.reply.includes(year), `${question}: ${answer.reply}`)
      }
    }
    const birthdayQuestion = await send('when were you born', sessionAtMood(50))
    assert.ok(conversation.birth.moodReplies.neutral.some(reply => birthdayQuestion.reply.includes(reply)))
    const identityQuestion = await send('who is steve jobs', sessionAtMood(50))
    assert.ok(conversation.identity.moodReplies.neutral.some(reply => identityQuestion.reply.includes(reply)))
    const testIdea = await send('how can i test an early idea', sessionAtMood(50))
    assert.ok(conversation.prototype.moodReplies.neutral.some(reply => testIdea.reply.includes(reply)))
    const generateIdea = await send('give me an idea for a prototype', sessionAtMood(50))
    assert.ok(Object.values(ideas).some(area => area.replies.some(idea => generateIdea.reply.includes(idea))))
    for (const request of ['ideas?', 'any ideas?', 'inspire me', 'brainstorm with me', 'I need some ideas please', 'what should I build', 'an idea for an app', 'show me an idea']) {
      const result = await send(request, sessionAtMood(50))
      assert.ok(Object.values(ideas).some(area => area.replies.some(idea => result.reply.includes(idea))), `${request}: ${result.reply}`)
    }

    // Every listed idea-area keyword should draw from its own area.
    for (const [areaName, area] of Object.entries(ideas)) {
      for (const keyword of area.keywords) {
        const result = await send(`give me an idea for ${keyword}`, sessionAtMood(50))
        assert.ok(area.replies.some(idea => result.reply.endsWith(idea)),
          `Idea keyword ${JSON.stringify(keyword)} should select ${areaName}: ${result.reply}`)
        assert.equal(result.mood, Math.max(0, Math.min(100, 50 + area.mood)), `${areaName}: mood`)
      }
    }

    // Related questions should both receive answers rather than a repeat penalty.
    const followUpSession = sessionAtMood(50)
    await send('why are you famous', followUpSession)
    const followUp = await send('what makes you popular', followUpSession)
    assert.ok(conversation.recognition.moodReplies.neutral.some(reply => followUp.reply.includes(reply)))
    assert.equal(followUp.mood, 50 + 2 * conversation.recognition.mood)

    // 49 and 59 cross a boundary after the reply, so this also checks the order.
    for (const [mood, tone] of [[0, 'negative'], [49, 'negative'], [50, 'neutral'], [59, 'neutral'], [60, 'positive'], [100, 'positive']]) {
      const data = await send('apple', sessionAtMood(mood))
      const reply = data.reply
      assert.ok(conversation.apple.moodReplies[tone].includes(reply), `Mood ${mood}: ${reply}`)
      assert.equal(data.mood, Math.min(100, mood + conversation.apple.mood))
    }

    // New topics and revised social topics match their own mood-specific replies.
    const topicsToCheck = [
      ['prototype', 'prototype'], ['product tradeoffs', 'product tradeoffs'],
      ['sorry', 'sorry'], ['who are you', 'identity'], ['how are you', 'how are you'],
      ['goodbye', 'goodbye'], ['thank', 'thanks'], ['genius', 'compliment'],
      ['advice', 'advice'], ['future', 'future'],
      ['wozniak', 'wozniak'], ['macintosh', 'macintosh'], ['next computer', 'next'],
      ['pixar', 'pixar'], ['focus', 'focus'], ['ipod', 'ipod'],
      ['innovation', 'innovation'], ['failure', 'failure'], ['joke', 'joke'],
      ['chatgpt', 'artificial intelligence'], ['apple car', 'unannounced products'],
      ['favorite product', 'favorite product'], ['birthday', 'birth'],
      ['adoption', 'adoption'], ['biological parents', 'biological parents'],
      ['mona simpson', 'mona simpson'], ['paul jobs', 'paul jobs'],
      ['clara jobs', 'clara jobs'], ['childhood', 'childhood'], ['school', 'school'],
      ['heathkit', 'heathkit'], ['hewlett packard', 'hewlett packard'],
      ['meeting woz', 'meeting wozniak'], ['blue box', 'blue box'],
      ['reed college', 'reed college'], ['dropped out', 'dropping out'],
      ['poor student', 'poor student'], ['breakout', 'breakout'], ['india', 'india'],
      ['zen', 'zen buddhism'], ['lsd', 'lsd'], ['vegetarian', 'diet'],
      ['hygiene', 'hygiene'], ['all one farm', 'all one farm'], ['religion', 'religion'],
      ['books', 'books'], ['apple name', 'apple name'], ['logo', 'apple logo'],
      ['founded apple', 'founding apple'], ['ron wayne', 'ron wayne'], ['garage', 'garage'],
      ['apple 1', 'apple 1'], ['byte shop', 'byte shop'], ['homebrew', 'homebrew computer club'],
      ['woz leaving', 'woz leaving'], ['markkula', 'mike markkula'], ['mike scott', 'mike scott'],
      ['apple ii', 'apple 2'], ['regis mckenna', 'regis mckenna'], ['ipo', 'ipo'],
      ['xerox parc', 'xerox parc'], ['apple lisa', 'lisa computer'],
      ['lisa brennan', 'lisa brennan'], ['apple iii', 'apple 3'], ['jef raskin', 'jef raskin'],
      ['mac team', 'mac team'], ['susan kare', 'susan kare'], ['1984 ad', '1984 ad'],
      ['ibm', 'ibm'], ['reality distortion', 'reality distortion field'],
      ['john sculley', 'john sculley'], ['fired', 'fired'], ['next cube', 'next cube'],
      ['paul rand', 'paul rand'], ['ross perot', 'ross perot'], ['nextstep', 'nextstep'],
      ['world wide web', 'world wide web'], ['bought pixar', 'buying pixar'],
      ['ed catmull', 'ed catmull'], ['john lasseter', 'john lasseter'],
      ['toy story', 'toy story'], ['finding nemo', 'pixar movies'],
      ['pixar ipo', 'pixar ipo'], ['disney', 'disney'], ['pixar building', 'pixar building'],
      ['laurene', 'laurene'], ['wedding', 'wedding'], ['children', 'children'],
      ['palo alto', 'home'], ['furniture', 'furniture'], ['mercedes', 'car'],
      ['turtleneck', 'clothes'], ['larry ellison', 'larry ellison'], ['bob dylan', 'bob dylan'],
      ['beatles', 'beatles'], ['music', 'music'], ['noah wyle', 'pirates of silicon valley'],
      ['sushi', 'sushi'], ['apple in the 90s', 'apple in the 90s'],
      ['gil amelio', 'gil amelio'], ['return to apple', 'coming back'],
      ['interim ceo', 'interim ceo'], ['microsoft deal', 'microsoft deal'],
      ['microsoft', 'microsoft'], ['bill gates', 'bill gates'],
      ['steve ballmer', 'steve ballmer'], ['think different', 'think different'],
      ['mac clones', 'mac clones'], ['newton', 'newton'], ['jony ive', 'jony ive'],
      ['imac', 'imac'], ['floppy disk', 'floppy disk'], ['tim cook', 'tim cook'],
      ['mac os x', 'mac os x'], ['apple store', 'apple store'], ['itunes', 'itunes'],
      ['u2', 'u2'], ['itunes for windows', 'itunes on windows'], ['intel', 'intel'],
      ['g4 cube', 'g4 cube'], ['rokr', 'rokr'], ['mobileme', 'mobileme'],
      ['keynote', 'keynote'], ['macbook air', 'macbook air'], ['laptop', 'laptop'],
      ['apple tv', 'apple tv'], ['iphone launch', 'iphone launch'],
      ['multitouch', 'multitouch'], ['gorilla glass', 'gorilla glass'],
      ['app store', 'app store'], ['ipad', 'ipad'], ['atari', 'atari'],
      ['retina display', 'retina display'], ['facetime', 'facetime'],
      ['antennagate', 'antennagate'], ['adobe flash', 'flash'], ['android', 'android'],
      ['eric schmidt', 'eric schmidt'], ['patents', 'patents'], ['pancreatic', 'health'],
      ['alternative medicine', 'alternative medicine'], ['liver transplant', 'liver transplant'],
      ['resignation', 'resignation'], ['mortality', 'death'], ['stanford speech', 'stanford speech'],
      ['connecting the dots', 'connecting the dots'], ['passion', 'passion'],
      ['stay hungry', 'stay hungry'], ['icloud', 'icloud'], ['apple park', 'apple park'],
      ['siri', 'siri'], ['walter isaacson', 'biography'], ['legacy', 'legacy'],
      ['philanthropy', 'philanthropy'], ['management', 'management'], ['a players', 'a players'],
      ['temper', 'temper'], ['perfectionism', 'perfectionism'], ['calligraphy', 'calligraphy'],
      ['customers', 'customers'], ['competition', 'competition'], ['michael dell', 'dell'],
      ['money', 'money'], ['education', 'education'], ['privacy', 'privacy'],
      ['facebook', 'facebook'], ['foxconn', 'foxconn'], ['regret', 'regret'],
      ['happiness', 'happiness'], ['walking meetings', 'walking meetings'],
      ['meetings', 'meetings'], ['silicon valley', 'silicon valley'], ['my idea', 'idea feedback']
    ]
    for (const [message, topic] of topicsToCheck) {
      for (const [mood, tone] of [[25, 'negative'], [50, 'neutral'], [75, 'positive']]) {
        const data = await send(message, sessionAtMood(mood))
        const reply = data.reply
        assert.ok(conversation[topic].moodReplies[tone].includes(reply), `${topic}, mood ${mood}: ${reply}`)
      }
    }

    // The warning uses the current mood and does not change it.
    const fallback = await send('@', sessionAtMood(50))
    assert.ok(inactivity.levels.find(level => level.name === 'calm').stayReplies.includes(fallback.reply))
    assert.equal(fallback.mood, 50)

    // Each idle cycle gives one warning, then the leave event ends the session.
    for (const mood of [25, 50, 75]) {
      const idleSession = sessionAtMood(mood)
      const warning = await send('@', idleSession)
      assert.equal(warning.mood, mood)
      assert.notEqual(warning.ended, true)
      assert.match(warning.reply, /ten (?:more )?seconds/i)
      const leaving = await send('#', idleSession)
      assert.equal(leaving.mood, 0)
      assert.equal(leaving.ended, true)
      const rejected = await fetch(baseUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'apple', sessionId: idleSession })
      })
      assert.equal(rejected.status, 409)
    }

    // A real message clears the server warning before another idle cycle.
    const resumedSession = sessionAtMood(50)
    await send('@', resumedSession)
    await send('apple', resumedSession)
    const prematureLeave = await fetch(baseUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '#', sessionId: resumedSession })
    })
    assert.equal(prematureLeave.status, 400)
    const nextWarning = await send('@', resumedSession)
    assert.notEqual(nextWarning.ended, true)

    // Unrecognised input gives guidance and the conversation can continue.
    const unknownSession = sessionAtMood(50)
    const unknown = await send('zzzzzzzzzzzzzzzzzzzz', unknownSession)
    assert.match(unknown.reply, /Apple, the iPhone or design/)
    assert.equal(unknown.mood, 45)
    const afterUnknown = await send('apple', unknownSession)
    assert.ok(conversation.apple.moodReplies.negative.some(reply => afterUnknown.reply.includes(reply)))
    assert.equal(afterUnknown.mood, 45 + conversation.apple.mood)

    for (const mood of [25, 50, 75]) {
      const guidance = await send('zzzzzzzzzzzzzzzzzzzz', sessionAtMood(mood))
      assert.match(guidance.reply, /Apple, the iPhone or design/)
      assert.equal(guidance.mood, mood - 5)
    }

    // Idea decks retain their content while the introduction reflects the prior mood.
    for (const [mood, prompts] of [
      [25, ['Focus on this idea:', 'Start with this idea:']],
      [50, ['Here is an idea:', 'Consider this idea:']],
      [75, ['Here is an idea worth exploring:', 'This could be interesting:']]
    ]) {
      const data = await send('give me an idea for an app', sessionAtMood(mood))
      const reply = data.reply
      assert.ok(prompts.some(prompt => reply.startsWith(prompt + ' ')))
      assert.ok(ideas['idea app'].replies.some(idea => reply.endsWith(idea)))
      assert.equal(data.mood, mood + ideas['idea app'].mood)
    }
    const ideaSession = sessionAtMood(50)
    const firstIdea = await send('give me an idea for an app', ideaSession)
    const secondIdea = await send('give me an idea for an app', ideaSession)
    const selectedIdea = result => ideas['idea app'].replies.find(idea =>
      result.reply.endsWith(idea)
    )
    assert.ok(selectedIdea(firstIdea) && selectedIdea(secondIdea))
    assert.notEqual(selectedIdea(firstIdea), selectedIdea(secondIdea))
    const thirdIdea = await send('another one', ideaSession)
    const fourthIdea = await send('give me another idea', ideaSession)
    assert.ok(selectedIdea(thirdIdea) && selectedIdea(fourthIdea))
    assert.equal(new Set([firstIdea, secondIdea, thirdIdea, fourthIdea].map(selectedIdea)).size, 4)
    const ideaDetails = await send('what do you mean?', ideaSession)
    assert.match(ideaDetails.reply, /prototype/)
    assert.equal(ideaDetails.mood, fourthIdea.mood)
    const prototypeAnswer = await send('yes', ideaSession)
    assert.ok(conversation.prototype.moodReplies[getReplyTone(ideaDetails.mood)].includes(prototypeAnswer.reply))
    const musicSession = sessionAtMood(50)
    const musicIdeas = new Set()
    for (let index = 0; index < ideas['idea music'].replies.length; index++) {
      const result = await send('give me an idea for music', musicSession)
      const selected = ideas['idea music'].replies.find(idea =>
        result.reply.endsWith(idea)
      )
      assert.ok(selected, 'music request should return a music idea')
      assert.ok(!musicIdeas.has(selected), 'music deck should not repeat before it is exhausted')
      musicIdeas.add(selected)
    }
    const lastMusicIdea = [...musicIdeas].at(-1)
    const nextCycle = await send('give me an idea for music', musicSession)
    const nextMusicIdea = ideas['idea music'].replies.find(idea =>
      nextCycle.reply.endsWith(idea)
    )
    assert.ok(nextMusicIdea)
    assert.notEqual(nextMusicIdea, lastMusicIdea, 'a refilled deck should not repeat its previous idea')

    // A recognised typo still receives a mood-selected answer and a penalty.
    const typo = await send('iphnoe', sessionAtMood(49))
    assert.ok(conversation.iphone.moodReplies.negative.some(reply => typo.reply.includes(reply)))
    assert.equal(typo.mood, 49 + conversation.iphone.mood - 5)
    const specificTypo = await send('tell me about the apple iphnoe', sessionAtMood(50))
    assert.ok(conversation.iphone.moodReplies.neutral.some(reply => specificTypo.reply.includes(reply)))
    assert.equal(specificTypo.mood, 50 + conversation.iphone.mood - 5)
    const clearPhrase = await send('tell me about the apple lisa', sessionAtMood(50))
    assert.ok(conversation['lisa computer'].moodReplies.neutral.some(reply => clearPhrase.reply.includes(reply)))
    assert.equal(clearPhrase.mood, 50 + conversation['lisa computer'].mood)
    for (const [mood, tone] of [[0, 'negative'], [50, 'neutral'], [60, 'positive']]) {
      const typoResult = await send('iphnoe', sessionAtMood(mood))
      assert.ok(conversation.iphone.moodReplies[tone].some(reply => typoResult.reply.includes(reply)))
      assert.equal(typoResult.mood, Math.max(0, mood + conversation.iphone.mood - 5))
    }

    // Repeating a topic still follows the existing repeat rule.
    const repeatedSession = sessionAtMood(50)
    await send('apple', repeatedSession)
    const repeated = await send('apple', repeatedSession)
    assert.equal(repeated.mood, 50 + conversation.apple.mood - 5)
    assert.ok(!conversation.apple.moodReplies.neutral.some(reply => repeated.reply.includes(reply)))

    // Ending one session rejects further chat and mood resets without affecting another.
    const endedSession = sessionAtMood(25)
    endSession(endedSession)
    const endedChat = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'apple', sessionId: endedSession })
    })
    assert.equal(endedChat.status, 409)
    assert.equal((await endedChat.json()).ended, true)
    const moodUrl = baseUrl.replace('/chat', '/mood')
    const endedMood = await fetch(`${moodUrl}?sessionId=${endedSession}`)
    assert.deepEqual(await endedMood.json(), { mood: 25, ended: true })
    const reset = await fetch(`${moodUrl}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: endedSession })
    })
    assert.equal(reset.status, 409)
    const newSession = randomUUID()
    const freshMood = await fetch(`${moodUrl}?sessionId=${newSession}`)
    assert.deepEqual(await freshMood.json(), { mood: 50, ended: false })
    const newReply = await send('apple', newSession)
    assert.equal(newReply.mood, 50 + conversation.apple.mood)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})

const express = require('express')
const {
  parseSessionId, getMood, isSessionEnded, endSession, changeMood, getLastTurn, setLastTurn,
  drawIdea, hasInactivityWarning, setInactivityWarning, recordInsult
} = require('../mood')
const { getReplyTone } = require('../chat-policy')
const {
  pickRandom, pickTopicReply, shortReply, correctShortReply, clarifyShortReply,
  withFollowUp, offerProductChoices, hasHistoricalRedirect, isSocialTopic
} = require('../chat-replies')
const { findClosestKeyword, findClosestPhrase } = require('../spelling')
const { matchIntent, wantsIdea } = require('../intent-matcher')
const { getProductChoices, findProductMatch } = require('../apple-products')

const router = express.Router()
const MAX_MESSAGE_LENGTH = 150
const WITHDRAWAL_MOOD = 10

// Topics: { "topic": { "keywords": [...], "replies": [...], "mood": number } }
const conversation = require('../data/conversation.json')
const insult = conversation.insult
const directCommands = new Set([
  'you suck', 'fuck you', 'fuck off', 'screw you', 'shut up', 'hate you', 'i hate you',
  'piss off', 'bugger off', 'get stuffed', 'get lost', 'go to hell'
])
const standaloneInsults = new Set(['piece of shit', 'piece of crap'])
const insultDescriptors = [...new Set(insult.keywords
  .filter(keyword => !directCommands.has(keyword))
  .map(keyword => keyword.replace(/^(?:you are|you're|you) /, '')))]
const insultMentions = [...insultDescriptors, ...directCommands]
const insultSpelling = insultDescriptors.map(phrase => ({ phrase, meaning: 'insult', words: phrase.split(' ') }))

// Every keyword and the topic it belongs to, e.g. { "hi": "greeting", "woz": "wozniak" }
const topicOfKeyword = {}
for (const topic in conversation) {
  if (topic === 'insult') continue
  for (const keyword of conversation[topic].keywords) {
    topicOfKeyword[keyword] = topic
  }
}

// Inactivity messages are chosen using the current session mood.
// Levels are ordered from the highest minMood to the lowest
const inactivity = require('../data/inactivity.json')

// Ideas: { "idea topic": { "keywords": [...], "replies": [ideas], "mood": number } }
const ideas = require('../data/ideas.json')

// Every idea area keyword and its area, e.g. { "music": "idea music" }
const areaOfKeyword = {}
for (const area in ideas) {
  for (const keyword of ideas[area].keywords) {
    areaOfKeyword[keyword] = area
  }
}

// Every idea of every area in one list, used when the user does not name an area
const allIdeas = []
for (const area in ideas) {
  for (const text of ideas[area].replies) {
    allIdeas.push({ text: text, mood: ideas[area].mood })
  }
}

// The topic for users who share their own idea, it must not start idea mode
const IDEA_FEEDBACK_TOPIC = 'idea feedback'

// Used when the message has no known keyword
const defaultResponse = {
  replies: ["I don't recognise that question. Try asking me about Apple, the iPhone or design."],
  moodReplies: {
    positive: [
      "I'm not sure I follow. Try asking me about Apple, the iPhone or design.",
      "Let's try another angle. Ask me about Apple, the iPhone or design."
    ],
    neutral: [
      "I don't recognise that question. Try asking me about Apple, the iPhone or design.",
      "I'm not sure what you mean. Ask me about Apple, the iPhone or design instead."
    ],
    negative: [
      "I can't identify that question. Be specific: ask about Apple, the iPhone or design.",
      "Let's be clear. Try asking about Apple, the iPhone or design."
    ]
  },
  mood: -5
}

// Extra mood lost when the user misspells a keyword
const TYPO_PENALTY = 5

// Mood lost when the user asks about the same topic twice in a row
const REPEAT_PENALTY = 5

// Short prompts for corrected typos and repeated topics, grouped by current mood.
const typoPrompts = {
  positive: ['I think you meant', 'Perhaps you meant'],
  neutral: ['I think you meant', 'I read that as'],
  negative: ['Be precise; I think you meant', 'Let\'s be clear; I read that as']
}
const repeatPrompts = {
  positive: ['We just discussed that. Try a different question about the Macintosh, Apple or design.', 'We covered that topic. Explore the Macintosh, Apple or design.'],
  neutral: ['We just discussed that topic. Try a different question about the Macintosh, Apple or design.', 'We covered that already. Pick the Macintosh, Apple or design.'],
  negative: ['We just covered that. Ask something different about the Macintosh, Apple or design.', 'We discussed that topic already. Be specific about the Macintosh, Apple or design.']
}
// Keep the idea itself in its existing shuffled deck; vary Steve's introduction.
const ideaPrompts = {
  positive: ['Here is an idea worth exploring:', 'This could be interesting:'],
  neutral: ['Here is an idea:', 'Consider this idea:'],
  negative: ['Focus on this idea:', 'Start with this idea:']
}

/**
 * Checks if the message has the keyword as a whole word,
 * so "hi" matches "hi steve" but not "this" or "think".
 * A plural "s" is allowed too, so "iphones" matches "iphone".
 */
function containsKeyword(message, keyword) {
  // special case for making steve wait, response not possible for the user to send
  if (keyword === '@' || keyword === '#') {
    return message === keyword
  }
  // Product punctuation is literal. A name like "apple tv+" ends in punctuation.
  const escaped = keyword.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
  const plural = /\w$/.test(keyword) ? 's?' : ''
  const pattern = new RegExp('\\b' + escaped + plural + '(?!\\w)')
  return pattern.test(message)
}

/** Accept direct address and a small set of complete hostile utterances. */
function isDirectInsult(message) {
  const text = message.replace(/[.!]+$/, '').trim()
  const addressed = text.match(/^steve(?: jobs)?(?:, +| +)(.+)$/)?.[1]
  const direct = addressed ?? text
  if (directCommands.has(direct) || standaloneInsults.has(direct.replace(/^a /, ''))) return true
  const target = direct.match(/^(?:you are|you're|youre|you) (.+)$/)?.[1] ?? addressed
  if (!target) return false
  const descriptor = target.replace(/^(?:(?:a|an|such|really|so|very|absolutely|absolute|just|total|complete|fucking|bloody|proper|utter|right|damn) )+/, '')
  return insultDescriptors.includes(descriptor) || Boolean(findClosestPhrase(descriptor, insultSpelling)?.phrase)
}


/**
 * Gives an idea for the area named in the message (the longest area keyword wins),
 * or from all areas if none is named. Ideas come from a shuffled deck, so the same
 * idea is not given again until all the others have been given. Returns { text, mood, area }.
 */
function pickIdea(message, sessionId, preferredArea = null) {
  let area = preferredArea
  let matchedKeyword = ''
  for (const keyword in areaOfKeyword) {
    if (keyword.length > matchedKeyword.length && containsKeyword(message, keyword)) {
      area = areaOfKeyword[keyword]
      matchedKeyword = keyword
    }
  }

  if (area === null || area === 'all') {
    return { ...drawIdea('all', allIdeas, sessionId), area: 'all' }
  }

  const areaIdeas = ideas[area].replies.map(text => ({ text: text, mood: ideas[area].mood }))
  return { ...drawIdea(area, areaIdeas, sessionId), area }
}

/**
 * Returns the inactivity level (delighted, happy, calm, annoyed or furious) for a mood.
 */
function getInactivityLevel(mood) {
  return inactivity.levels.find(level => mood >= level.minMood) || inactivity.levels[inactivity.levels.length - 1]
}

/**
 * Show a warning without changing mood, or end a warned session on withdrawal.
 * The frontend schedules the warning and withdrawal after the chosen idle times.
 */
function handleInactivity(res, sessionId, isLeaving) {
  const currentMood = getMood(sessionId)
  const level = getInactivityLevel(currentMood)

  if (!isLeaving) {
    setInactivityWarning(true, sessionId)
    return res.json({ reply: pickRandom(level.stayReplies), mood: currentMood })
  }

  if (!hasInactivityWarning(sessionId)) {
    return res.status(400).json({ error: 'Inactivity warning required' })
  }

  return leaveConversation(res, sessionId, level.leaveReplies)
}

/**
 * Send a final reply, set the mood to 0 and end the session.
 * Used for inactivity, direct insults and low mood.
 */
function leaveConversation(res, sessionId, leaveReplies) {
  const mood = changeMood(-getMood(sessionId), sessionId)
  endSession(sessionId)
  return res.json({ reply: pickRandom(leaveReplies), mood: mood, ended: true })
}

/**
 * Suggests the recognised keyword before answering a misspelled question.
 */
function makeComplaint(keyword, mood) {
  return `${pickRandom(typoPrompts[getReplyTone(mood)])} "${keyword}".`
}

/**
 * Resolve requests for another idea to the previous category or the general deck.
 */
function ideaContinuation(text, ideaArea) {
  // A short request for another idea keeps the current deck.
  const anotherIdea = /^(?:please )?(?:(?:give|show|tell) me )?(?:another|a different|one more|more) ideas?(?: please)?$/.test(text)
  const anotherFromContext = ideaArea &&
    /^(?:please )?(?:(?:give|show|tell) me )?(?:another(?: one)?|a different one|one more)(?: please)?$/.test(text)
  return anotherIdea || anotherFromContext ? ideaArea || 'all' : null
}

/**
 * Apply the turn's mood change before choosing whether to reply or leave.
 */
function sendTurn(res, turn, sessionId, previousMood, moodChange = 0) {
  const mood = moodChange === 0 ? previousMood : changeMood(moodChange, sessionId)
  if (mood < previousMood && mood <= WITHDRAWAL_MOOD) {
    return leaveConversation(res, sessionId, ["I've had enough for now. Goodbye."])
  }
  setLastTurn(turn, sessionId)
  return res.json({ reply: turn.reply, followUp: turn.followUp, mood })
}

/**
 * POST /api/chat
 * Body: { message: "Tell me about the iPhone", sessionId: "..." }
 * Response: { reply: "The iPhone changed everything...", followUp: "Want to know how multi-touch works?", mood: 60 }
 * The followUp field is optional.
 * When Jobs leaves: { reply: "parting line", mood: 0, ended: true }
 */
router.post('/', (req, res) => {
  const { message, sessionId: requestedSessionId } = req.body ?? {}
  const text = typeof message === 'string' ? message.trim() : ''
  if (!text) {
    return res.status(400).json({ error: 'Message must be a non-empty string' })
  }
  if (Array.from(text).length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Messages can contain up to ${MAX_MESSAGE_LENGTH} characters.` })
  }
  const sessionId = parseSessionId(requestedSessionId)
  if (sessionId === null) return res.status(400).json({ error: 'Invalid session ID' })

  // Lower case so "iPhone" and "iphone" both match
  const userMessage = text.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ')
  // A final question mark or full stop does not make it a new question.
  const repeatText = userMessage.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim()
  if (isSessionEnded(sessionId)) {
    return res.status(409).json({ error: 'Session ended', ended: true })
  }

  // The user cannot type these symbols; timer events do not change the last topic.
  if (userMessage === inactivity.warningKeyword || userMessage === inactivity.leaveKeyword) {
    return handleInactivity(res, sessionId, userMessage === inactivity.leaveKeyword)
  }

  // A real message, so the next silence starts with a warning again
  setInactivityWarning(false, sessionId)

  // Short answers use the current tone without a typo, repeat or unknown-topic penalty.
  const previous = getLastTurn(sessionId)
  const currentMood = getMood(sessionId)
  if (isDirectInsult(userMessage)) {
    if (recordInsult(sessionId) >= 2) return leaveConversation(res, sessionId, insult.leaveReplies)
    return sendTurn(res, { topic: 'insult', reply: pickRandom(insult.replies) }, sessionId, currentMood, insult.mood)
  }
  let continuationArea = ideaContinuation(repeatText, previous.ideaArea)
  const turn = continuationArea ? null : shortReply(userMessage, currentMood, previous)
  if (turn) return sendTurn(res, turn, sessionId, currentMood)

  // Prefer a question's topic over an accompanying greeting.
  // Within either group, the longest keyword is the most specific match.
  let topic = null
  let matchedKeyword = ''
  for (const keyword in topicOfKeyword) {
    const candidateTopic = topicOfKeyword[keyword]
    const priority = topic === 'greeting' && candidateTopic !== 'greeting'
    const sameGroup = topic === null || (topic === 'greeting') === (candidateTopic === 'greeting')
    if ((priority || (sameGroup && keyword.length > matchedKeyword.length)) && containsKeyword(userMessage, keyword)) {
      topic = candidateTopic
      matchedKeyword = keyword
    }
  }

  // Use contextual intent only when it does not override a more specific topic.
  const intent = matchIntent(userMessage, topic === 'greeting' ? null : topic)
  if (intent) topic = intent

  // Idea testing is different from asking Steve to generate an idea.
  let isIdeaRequest = continuationArea !== null ||
    (wantsIdea(userMessage) && topic !== IDEA_FEEDBACK_TOPIC && intent !== 'prototype')

  if (!isIdeaRequest) {
    const products = getProductChoices(userMessage)
    if (products) return sendTurn(res, offerProductChoices(products, currentMood), sessionId, currentMood)
    if (topic === null && insultMentions.some(keyword => containsKeyword(userMessage, keyword))) {
      return res.json({ reply: 'Give me a topic or ask me a question.', mood: currentMood })
    }
  }

  // Check typos when nothing matched, or when a broad single-word match might
  // be hiding a more specific misspelled keyword (for example, apple iphnoe).
  // An exact keyword is never itself a typo for a related product or model.
  let typo = null
  if (!isIdeaRequest && !intent) {
    const product = findProductMatch(userMessage, isSocialTopic(topic) ? '' : matchedKeyword)
    if (product && product.topic !== topic) {
      if (product.corrected) typo = product
      topic = product.topic
      matchedKeyword = product.keyword
    }
  }
  if (!typo && !isIdeaRequest && (topic === null || (matchedKeyword && !matchedKeyword.includes(' ')))) {
    const candidate = findClosestKeyword(userMessage, Object.keys(topicOfKeyword))
    const isMoreSpecific = candidate && candidate.distance === 1 &&
      !candidate.keyword.includes(' ') && candidate.keyword.length >= 5 &&
      candidate.keyword.length > matchedKeyword.length && topicOfKeyword[candidate.keyword] !== topic &&
      !Object.hasOwn(topicOfKeyword, candidate.typedText) && candidate.typedText !== `${matchedKeyword}s` &&
      candidate.keyword !== candidate.typedText + 's' && candidate.typedText !== candidate.keyword + 's'
    if (candidate && (topic === null || (!intent && isMoreSpecific))) {
      typo = candidate
      topic = topicOfKeyword[candidate.keyword]
    }
  }

  // A social keyword inside a phrase (such as "sorry") can be less specific
  // than the whole reply, but factual topics and idea requests keep priority.
  const partialSocial = isSocialTopic(topic) && userMessage !== matchedKeyword
  if ((topic === null || partialSocial) && !isIdeaRequest) {
    const correction = correctShortReply(userMessage)
    if (correction?.ambiguous && topic === null) {
      return sendTurn(res, clarifyShortReply(currentMood, previous), sessionId, currentMood)
    }
    if (correction?.phrase) {
      continuationArea = ideaContinuation(correction.phrase, previous.ideaArea)
      isIdeaRequest = continuationArea !== null
      if (!isIdeaRequest) {
        const correctedTurn = shortReply(correction.phrase, currentMood, previous)
        if (correctedTurn) return sendTurn(res, correctedTurn, sessionId, currentMood)
      }
    }
    if (topic === null && !isIdeaRequest && (previous.offeredTopic || previous.topicChoices || previous.productChoices)) {
      // An unrecognised input should not consume an offer the user has not answered.
      return sendTurn(res, clarifyShortReply(currentMood, previous), sessionId, currentMood, defaultResponse.mood)
    }
  }

  let reply
  let moodChange
  let ideaArea
  let answeredTopic = false

  if (isIdeaRequest) {
    // Ideas never count as a repeat, every answer is a different idea
    const idea = pickIdea(continuationArea ? '' : userMessage, sessionId, continuationArea)
    reply = `${pickRandom(ideaPrompts[getReplyTone(getMood(sessionId))])} ${idea.text}`
    moodChange = idea.mood
    ideaArea = idea.area
    topic = null
  } else if (topic === null) {
    // Nothing matched at all
    reply = pickTopicReply(defaultResponse, getMood(sessionId))
    moodChange = defaultResponse.mood
  } else if (topic === previous.topic && repeatText === previous.message) {
    // Only an identical consecutive question gets the repeat penalty.
    // Keep the historical offer available for a later product.
    answeredTopic = hasHistoricalRedirect(topic)
    reply = answeredTopic
      ? pickTopicReply(conversation[topic], currentMood, previous.reply)
      : pickRandom(repeatPrompts[getReplyTone(currentMood)])
    moodChange = -REPEAT_PENALTY
  } else if (typo) {
    // Suggest the recognised word before answering and applying the typo penalty.
    reply = makeComplaint(typo.keyword, getMood(sessionId)) + ' ' + pickTopicReply(conversation[topic], getMood(sessionId))
    moodChange = conversation[topic].mood - TYPO_PENALTY
    answeredTopic = true
  } else {
    // Normal answer, one of the topic's replies picked at random
    reply = pickTopicReply(conversation[topic], getMood(sessionId))
    moodChange = conversation[topic].mood
    answeredTopic = true
  }

  const answeredTurn = { topic, message: repeatText, reply, ideaArea }
  const nextTurn = answeredTopic ? withFollowUp(answeredTurn, currentMood, previous) : answeredTurn
  return sendTurn(res, nextTurn, sessionId, currentMood, moodChange)
})

module.exports = router

const express = require('express')
const {
  getMood, isSessionEnded, endSession, changeMood, getLastTopic, setLastTopic,
  getLastMessage, setLastMessage, drawIdea, hasInactivityWarning, setInactivityWarning
} = require('../mood')
const { getReplyTone, shouldWithdraw } = require('../chat-policy')
const { findClosestKeyword } = require('../spelling')
const { matchIntent, wantsIdea } = require('../intent-matcher')

const router = express.Router()

// Topics: { "topic": { "keywords": [...], "replies": [...], "mood": number } }
const conversation = require('../data/conversation.json')

// Every keyword and the topic it belongs to, e.g. { "hi": "greeting", "woz": "wozniak" }
const topicOfKeyword = {}
for (const topic in conversation) {
  for (const keyword of conversation[topic].keywords) {
    topicOfKeyword[keyword] = topic
  }
}

// Inactivity: { "keyword": "@", "mood": number, "leaveAtMood": number,
//   "levels": [{ "name", "minMood", "stayReplies", "leaveReplies" }] }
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
  neutral: ['I think you meant', 'Did you mean'],
  negative: ['Be precise; I think you meant', 'Let\'s be clear; did you mean']
}
const repeatPrompts = {
  positive: ['We just discussed that. What else would you like to know?', 'We covered that topic. Try asking about another part of my work.'],
  neutral: ['We just discussed that topic. Try a different question.', 'We covered that already. Ask me about another topic.'],
  negative: ['We just covered that. Ask me something different.', 'We discussed that topic already. Be specific about something else.']
}
// Keep the idea itself in its existing shuffled deck; vary Steve's introduction.
const ideaPrompts = {
  positive: ['Here is an idea worth exploring:', 'This could be interesting:'],
  neutral: ['Here is an idea:', 'Consider this idea:'],
  negative: ['Focus on this idea:', 'Start with this idea:']
}

/**
 * Returns a random item from a list.
 */
function pickRandom(list) {
  const randomIndex = Math.floor(Math.random() * list.length)
  return list[randomIndex]
}

// Use the mood before this message changes it; keep older topics as fallbacks.
function pickTopicReply(topic, mood) {
  const tone = getReplyTone(mood)
  const moodReplies = topic.moodReplies?.[tone]
  const replies = Array.isArray(moodReplies) && moodReplies.length > 0
    ? moodReplies
    : topic.replies
  return pickRandom(replies)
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
  // \b means the start or end of a word
  const pattern = new RegExp('\\b' + keyword + 's?\\b')
  return pattern.test(message)
}


/**
 * Gives an idea for the area named in the message (the longest area keyword wins),
 * or from all areas if none is named. Ideas come from a shuffled deck, so the same
 * idea is not given again until all the others have been given. Returns { text, mood }.
 */
function pickIdea(message, sessionId) {
  let area = null
  let matchedKeyword = ''
  for (const keyword in areaOfKeyword) {
    if (keyword.length > matchedKeyword.length && containsKeyword(message, keyword)) {
      area = areaOfKeyword[keyword]
      matchedKeyword = keyword
    }
  }

  if (area === null) {
    return drawIdea('all', allIdeas, sessionId)
  }

  const areaIdeas = ideas[area].replies.map(text => ({ text: text, mood: ideas[area].mood }))
  return drawIdea(area, areaIdeas, sessionId)
}

/**
 * Returns the inactivity level (delighted, happy, calm, annoyed or furious) for a mood.
 */
function getInactivityLevel(mood) {
  return inactivity.levels.find(level => mood >= level.minMood) || inactivity.levels[inactivity.levels.length - 1]
}

/**
 * Answers a user who has gone quiet. Before replying, Jobs decides whether to leave:
 * the first nudge is always a warning. After that the lower his mood the more likely
 * he leaves (see chat-policy.js), and he always leaves once the nudge takes his mood
 * to leaveAtMood or below. The reply matches his mood and his decision.
 * Only silence can make him leave: ordinary messages are answered at any mood.
 */
function handleInactivity(res, sessionId) {
  // The decision and the tone use the mood before this nudge changes it
  const moodBefore = getMood(sessionId)
  const level = getInactivityLevel(moodBefore)
  const isFirstWarning = !hasInactivityWarning(sessionId)

  const mood = changeMood(inactivity.mood, sessionId)

  const leaves = !isFirstWarning &&
    (shouldWithdraw(moodBefore, true) || mood <= inactivity.leaveAtMood)

  if (leaves) {
    // The session ends with this final reply, later messages get a 409
    endSession(sessionId)
    return res.json({ reply: pickRandom(level.leaveReplies), mood: mood, ended: true })
  }

  setInactivityWarning(true, sessionId)
  res.json({ reply: pickRandom(level.stayReplies), mood: mood })
}

/**
 * Suggests the recognised keyword before answering a misspelled question.
 */
function makeComplaint(keyword, mood) {
  return `${pickRandom(typoPrompts[getReplyTone(mood)])} "${keyword}".`
}

/**
 * POST /api/chat
 * Body: { message: "Tell me about the iPhone", sessionId: "..." }
 * Response: { reply: "The iPhone changed everything...", mood: 60 }
 * When Jobs leaves: { reply: "parting line", mood: 8, ended: true }
 */
router.post('/', (req, res) => {
  // Lower case so "iPhone" and "iphone" both match
  const userMessage = (req.body.message || '').toLowerCase()
  // A final question mark or full stop does not make it a new question.
  const repeatText = userMessage.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim()
  const sessionId = req.body.sessionId || 'default'

  if (isSessionEnded(sessionId)) {
    return res.status(409).json({ error: 'Session ended', ended: true })
  }

  // The front end sends '@' when the user has gone quiet, the user can never type it.
  // Jobs either leaves or warns, and the last topic does not change.
  if (userMessage === inactivity.keyword) {
    return handleInactivity(res, sessionId)
  }

  // A real message, so the next silence starts with a warning again
  setInactivityWarning(false, sessionId)

  // 1. Look for a keyword written correctly. If several match, the longest one wins
  //    because it is the most specific: "apple lisa" beats "apple", "your father" beats "father"
  let topic = null
  let matchedKeyword = ''
  for (const keyword in topicOfKeyword) {
    if (keyword.length > matchedKeyword.length && containsKeyword(userMessage, keyword)) {
      topic = topicOfKeyword[keyword]
      matchedKeyword = keyword
    }
  }

  // Use contextual intent only when it does not override a more specific topic.
  const intent = matchIntent(userMessage, topic)
  if (intent) topic = intent

  // Idea testing is different from asking Steve to generate an idea.
  const isIdeaRequest = wantsIdea(userMessage) && topic !== IDEA_FEEDBACK_TOPIC && intent !== 'prototype'

  // Check typos when nothing matched, or when a broad single-word match might
  // be hiding a more specific misspelled keyword (for example, apple iphnoe).
  let typo = null
  if (!isIdeaRequest && (topic === null || (matchedKeyword && !matchedKeyword.includes(' ')))) {
    const candidate = findClosestKeyword(userMessage, Object.keys(topicOfKeyword))
    const isMoreSpecific = candidate && candidate.distance === 1 &&
      !candidate.keyword.includes(' ') && candidate.keyword.length >= 5 &&
      candidate.keyword.length > matchedKeyword.length && topicOfKeyword[candidate.keyword] !== topic &&
      candidate.keyword !== candidate.typedText + 's' && candidate.typedText !== candidate.keyword + 's'
    if (candidate && (topic === null || (!intent && isMoreSpecific))) {
      typo = candidate
      topic = topicOfKeyword[candidate.keyword]
    }
  }

  let reply
  let moodChange

  if (isIdeaRequest) {
    // Ideas never count as a repeat, every answer is a different idea
    const idea = pickIdea(userMessage, sessionId)
    reply = `${pickRandom(ideaPrompts[getReplyTone(getMood(sessionId))])} ${idea.text}`
    moodChange = idea.mood
    topic = null
  } else if (topic === null) {
    // Nothing matched at all
    reply = pickTopicReply(defaultResponse, getMood(sessionId))
    moodChange = defaultResponse.mood
  } else if (topic === getLastTopic(sessionId) && repeatText === getLastMessage(sessionId)) {
    // Only an identical consecutive question gets the repeat penalty.
    reply = pickRandom(repeatPrompts[getReplyTone(getMood(sessionId))])
    moodChange = -REPEAT_PENALTY
  } else if (typo) {
    // Suggest the recognised word before answering and applying the typo penalty.
    reply = makeComplaint(typo.keyword, getMood(sessionId)) + ' ' + pickTopicReply(conversation[topic], getMood(sessionId))
    moodChange = conversation[topic].mood - TYPO_PENALTY
  } else {
    // Normal answer, one of the topic's replies picked at random
    reply = pickTopicReply(conversation[topic], getMood(sessionId))
    moodChange = conversation[topic].mood
  }

  setLastTopic(topic, sessionId)
  setLastMessage(topic === null ? null : repeatText, sessionId)

  // Every answer makes Jobs a bit happier or angrier
  const mood = changeMood(moodChange, sessionId)

  // The frontend uses mood separately for the status display and appearance.
  res.json({ reply: reply, mood: mood })
})

module.exports = router

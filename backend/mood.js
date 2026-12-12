// Stores Jobs' mood, the last topic and the decks of ideas per session while the server is running.
// 0 = furious, 50 = neutral, 100 = delighted.

const DEFAULT_MOOD = 50
const MIN_MOOD = 0
const MAX_MOOD = 100

// Stores separate state per sessionId: { mood, ended, lastTopic, lastMessage, lastIdea, decks, inactivityWarned }
const sessions = new Map()

/**
 * Returns the state object for a given sessionId, creating one if it does not exist yet.
 */
function getSession(sessionId = 'default') {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      mood: DEFAULT_MOOD,
      ended: false,
      // Keyword Jobs answered last, used to notice the same question twice in a row
      lastTopic: null,
      lastMessage: null,
      // Idea Jobs gave last, so a new deck never starts with the idea that ended the old one
      lastIdea: null,
      // One shuffled deck of ideas per area, e.g. { "idea music": [idea, idea, ...] }
      // Ideas are drawn one by one, so none comes twice until the whole deck is used up
      decks: {},
      // True once Jobs has nudged a quiet user and stayed, cleared when the user writes again
      inactivityWarned: false
    })
  }
  return sessions.get(sessionId)
}

/**
 * Returns the current mood for the session.
 */
function getMood(sessionId = 'default') {
  return getSession(sessionId).mood
}

// Once ended, a session cannot accept more messages or be reopened by mood reset.
function isSessionEnded(sessionId = 'default') {
  return getSession(sessionId).ended
}

function endSession(sessionId = 'default') {
  getSession(sessionId).ended = true
}

/**
 * Adds a positive or negative amount to the session's mood
 * and keeps the result between MIN_MOOD and MAX_MOOD.
 */
function changeMood(amount, sessionId = 'default') {
  const session = getSession(sessionId)
  session.mood = Math.min(MAX_MOOD, Math.max(MIN_MOOD, session.mood + amount))
  return session.mood
}

/**
 * Returns the keyword Jobs answered last for this session, or null.
 */
function getLastTopic(sessionId = 'default') {
  return getSession(sessionId).lastTopic
}

/**
 * Remembers the keyword Jobs just answered (null for an off-topic message) for this session.
 */
function setLastTopic(topic, sessionId = 'default') {
  getSession(sessionId).lastTopic = topic
}

/**
 * Returns true if Jobs has already warned the user about going quiet since their last message.
 */
function hasInactivityWarning(sessionId = 'default') {
  return getSession(sessionId).inactivityWarned
}

/**
 * Remembers (true) or forgets (false) that Jobs has warned the user since their last message.
 */
function setInactivityWarning(warned, sessionId = 'default') {
  getSession(sessionId).inactivityWarned = warned
}

function getLastMessage(sessionId = 'default') {
  return getSession(sessionId).lastMessage
}

function setLastMessage(message, sessionId = 'default') {
  getSession(sessionId).lastMessage = message
}

/**
 * Returns a copy of the list in random order (Fisher-Yates shuffle).
 */
function shuffle(list) {
  const result = list.slice()
  for (let index = result.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    const swap = result[index]
    result[index] = result[randomIndex]
    result[randomIndex] = swap
  }
  return result
}

/**
 * Draws the next idea from the session's deck with this key, e.g. "idea music" or "all".
 * When the deck is empty it is filled again with the candidates in a new random order.
 * Every idea comes once before any idea comes again.
 */
function drawIdea(key, candidates, sessionId = 'default') {
  const session = getSession(sessionId)

  if (!session.decks[key] || session.decks[key].length === 0) {
    session.decks[key] = shuffle(candidates)

    // The next idea is taken from the end, so move the last given idea away from there
    const lastIndex = session.decks[key].length - 1
    if (lastIndex > 0 && session.decks[key][lastIndex].text === session.lastIdea) {
      const swap = session.decks[key][0]
      session.decks[key][0] = session.decks[key][lastIndex]
      session.decks[key][lastIndex] = swap
    }
  }

  const idea = session.decks[key].pop()
  session.lastIdea = idea.text
  return idea
}

/**
 * Starts a fresh chat for this session: mood back to the default, no last topic and fresh decks of ideas.
 */
function resetMood(sessionId = 'default') {
  sessions.set(sessionId, {
    mood: DEFAULT_MOOD,
    ended: false,
    lastTopic: null,
    lastMessage: null,
    lastIdea: null,
    decks: {},
    inactivityWarned: false
  })
  return DEFAULT_MOOD
}

module.exports = {
  getMood, isSessionEnded, endSession, changeMood, getLastTopic, setLastTopic,
  getLastMessage, setLastMessage, drawIdea, resetMood, hasInactivityWarning, setInactivityWarning
}

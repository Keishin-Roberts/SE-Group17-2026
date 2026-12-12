// Stores Jobs' mood, the last topic and the decks of ideas per session while the server is running.
// 0 = furious, 50 = neutral, 100 = delighted.

const DEFAULT_MOOD = 50
const MIN_MOOD = 0
const MAX_MOOD = 100

// Stores separate state per sessionId: { mood, lastTopic, lastIdea, decks, withdrawn, inactivityWarned }
const sessions = new Map()

/**
 * Returns the state object for a given sessionId, creating one if it does not exist yet.
 */
function getSession(sessionId = 'default') {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      mood: DEFAULT_MOOD,
      // Keyword Jobs answered last, used to notice the same question twice in a row
      lastTopic: null,
      // Idea Jobs gave last, so a new deck never starts with the idea that ended the old one
      lastIdea: null,
      // One shuffled deck of ideas per area, e.g. { "idea music": [idea, idea, ...] }
      // Ideas are drawn one by one, so none comes twice until the whole deck is used up
      decks: {},
      // True once Jobs has left the chat
      withdrawn: false,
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
 * Returns true if Jobs has left the chat for this session.
 */
function isWithdrawn(sessionId = 'default') {
  return getSession(sessionId).withdrawn
}

/**
 * Marks that Jobs has left the chat for this session. Only resetMood brings him back.
 */
function withdraw(sessionId = 'default') {
  getSession(sessionId).withdrawn = true
}

/**
 * Returns true if Jobs has already nudged the user since their last message.
 */
function hasInactivityWarning(sessionId = 'default') {
  return getSession(sessionId).inactivityWarned
}

/**
 * Remembers (true) or forgets (false) that Jobs has nudged the user since their last message.
 */
function setInactivityWarning(warned, sessionId = 'default') {
  getSession(sessionId).inactivityWarned = warned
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
    lastTopic: null,
    lastIdea: null,
    decks: {},
    withdrawn: false,
    inactivityWarned: false
  })
  return DEFAULT_MOOD
}

module.exports = {
  getMood, changeMood, getLastTopic, setLastTopic, drawIdea, resetMood,
  isWithdrawn, withdraw, hasInactivityWarning, setInactivityWarning
}

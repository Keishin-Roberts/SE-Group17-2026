const express = require('express')
const { parseSessionId, getMood, isSessionEnded, resetMood } = require('../mood')

const router = express.Router()

/**
 * GET /api/mood
 * Returns Jobs' current mood.
 * Response: { mood: 50 }
 */
router.get('/', (req, res) => {
  const sessionId = parseSessionId(req.query.sessionId)
  if (sessionId === null) return res.status(400).json({ error: 'Invalid session ID' })
  res.json({ mood: getMood(sessionId), ended: isSessionEnded(sessionId) })
})

/**
 * POST /api/mood/reset
 * Sets the mood back to the default (50), e.g. for a "new chat" button.
 * Response: { mood: 50 }
 */
router.post('/reset', (req, res) => {
  const sessionId = parseSessionId(req.body?.sessionId)
  if (sessionId === null) return res.status(400).json({ error: 'Invalid session ID' })
  if (isSessionEnded(sessionId)) {
    return res.status(409).json({ error: 'Session ended', ended: true })
  }
  res.json({ mood: resetMood(sessionId) })
})

module.exports = router

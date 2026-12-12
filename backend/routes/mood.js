const express = require('express')
const { getMood, resetMood, isWithdrawn } = require('../mood')

const router = express.Router()

/**
 * GET /api/mood
 * Returns Jobs' current mood and whether he has left the chat.
 * Response: { mood: 50, withdrawn: false }
 */
router.get('/', (req, res) => {
  const sessionId = req.query.sessionId || 'default'
  res.json({ mood: getMood(sessionId), withdrawn: isWithdrawn(sessionId) })
})

/**
 * POST /api/mood/reset
 * Sets the mood back to the default (50), e.g. for a "new chat" button.
 * This also brings Jobs back if he had left the chat.
 * Response: { mood: 50, withdrawn: false }
 */
router.post('/reset', (req, res) => {
  const sessionId = req.body?.sessionId || 'default'
  res.json({ mood: resetMood(sessionId), withdrawn: false })
})

module.exports = router

const conversation = require('./data/conversation.json')
const shortReplies = require('./data/short-replies.json')
const followUps = require('./data/follow-ups.json')
const { getReplyTone } = require('./chat-policy')

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)]
}

// Keep older topics as fallbacks. A follow-up should give a different answer.
function pickTopicReply(topic, mood, previousReply = '') {
  const replies = topic.moodReplies?.[getReplyTone(mood)]
  const pool = Array.isArray(replies) && replies.length ? replies : topic.replies
  const alternatives = pool.filter(reply => !previousReply.endsWith(reply))
  return pickRandom(alternatives.length ? alternatives : pool)
}

// Match the entire message, so "no, tell me about Pixar" still reaches Pixar.
function normalise(text) {
  return text.toLowerCase().replace(/['’]/g, '').replace(/[,.!?…]+/g, ' ')
    .trim().replace(/\s+/g, ' ').replace(/^steve (?:jobs )?| steve(?: jobs)?$/g, '')
}

const intentByPhrase = new Map()
for (const [intent, group] of Object.entries(shortReplies)) {
  for (const phrase of group.phrases) intentByPhrase.set(normalise(phrase), intent)
}

const introductions = {
  positive: ["Here's the part I love.", "Here's where it gets interesting."],
  neutral: ["Here's an example.", "Let me explain."],
  negative: ["Look at the details.", "Here's the point."]
}

const socialTopics = new Set(['greeting', 'how are you', 'goodbye', 'thanks', 'sorry', 'compliment', 'insult', 'joke'])

// Return the reply and only the context needed for the next turn in this session.
function shortReply(text, mood, previous) {
  const intent = intentByPhrase.get(normalise(text))
  if (!intent) return null

  const tone = getReplyTone(mood)
  const options = shortReplies[intent][tone]
  const alternatives = options.filter(line => line !== previous.reply)
  const reply = pickRandom(alternatives.length ? alternatives : options)
  const topic = previous.topic
  const followUp = followUps[topic]

  if (intent === 'no') return { reply }
  if (intent === 'unsure' && !followUp) return { reply, offeredTopic: 'macintosh' }

  // A direct answer accepts only the most recent offer.
  if (previous.offeredTopic && ['yes', 'okay', 'more'].includes(intent)) {
    const offered = previous.offeredTopic
    return { topic: offered, reply: pickTopicReply(conversation[offered], mood) }
  }

  if ((intent === 'interesting' || intent === 'unsure') && followUp) {
    const lead = { positive: "Let's follow that thread.", neutral: 'All right.', negative: 'Pick one thing.' }
    return { topic, reply: lead[tone] + ' ' + followUp.question, offeredTopic: followUp.next, detailGiven: previous.detailGiven }
  }

  if (['why', 'really', 'more', 'yes'].includes(intent) && topic && !socialTopics.has(topic)) {
    if (followUp && !previous.detailGiven) {
      return { topic, reply: pickRandom(introductions[tone]) + ' ' + followUp.detail, detailGiven: true }
    }
    // With no authored reason, ask which point they mean instead of inventing a motive.
    if (intent !== 'why') {
      return { topic, reply: pickTopicReply(conversation[topic], mood, previous.reply), detailGiven: previous.detailGiven }
    }
  }

  return { topic, reply, detailGiven: previous.detailGiven }
}

module.exports = { pickRandom, pickTopicReply, shortReply }

const conversation = require('./data/conversation.json')
const shortReplies = require('./data/short-replies.json')
const followUps = require('./data/follow-ups.json')
const { getReplyTone } = require('./chat-policy')
const { findClosestPhrase } = require('./spelling')
const { pickProductChoice } = require('./apple-products')

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)]
}

/**
 * Pick a reply for the current tone, avoiding the previous text when possible.
 * @returns {string} A response from the topic or its fallback list.
 */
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

function withoutFillers(text) {
  return text.replace(/^(?:well|um|uh|erm|hmm) /, '').replace(/ (?:please|mate|then)$/, '')
}

/**
 * Allow casual fillers and common subject-selection paraphrases, while
 * requiring the entire remaining message to be a conversational request.
 */
function getShortIntent(text) {
  const direct = intentByPhrase.get(text)
  if (direct) return direct
  const brief = withoutFillers(text)
  const known = intentByPhrase.get(brief)
  if (known) return known
  if (/^(?:which|what) (?:one|subject|topic|option|part|of those(?: subjects| topics| options)?) (?:should (?:i|we) (?:choose|pick|discuss|talk about)|(?:do|would) you (?:suggest|recommend|pick|choose))$/.test(brief) ||
      /^(?:what (?:can|could|should|shall) (?:i|we) (?:ask(?: you)?|talk about|discuss|choose|pick)|what (?:do|would) you (?:suggest|recommend))$/.test(brief)) {
    return 'unsure'
  }
  if (/^(?:what do you mean by (?:that|it)|(?:can|could|would) you give me an example(?: of (?:that|it))?)$/.test(brief)) {
    return 'more'
  }
  return null
}

const introductions = {
  positive: ["Here's the part I love.", "Here's where it gets interesting."],
  neutral: ["Here's an example.", "Let me explain."],
  negative: ["Look at the details.", "Here's the point."]
}

const socialTopics = new Set(['greeting', 'how are you', 'goodbye', 'thanks', 'sorry', 'compliment', 'insult', 'joke'])

function isSocialTopic(topic) {
  return socialTopics.has(topic)
}

// These are the ordered lists offered in greetings, guidance and recovery messages.
const subjectMenus = [
  { wording: 'the Macintosh, Apple or design', topics: ['macintosh', 'apple', 'design'] },
  { wording: 'Apple, the iPhone or design', topics: ['apple', 'iphone', 'design'] }
]

function getSubjectChoices(previous) {
  if (previous.topicChoices) return previous.topicChoices
  if (!previous.reply) return subjectMenus[0].topics
  // The favourite-product answer names these three products in this order.
  if (previous.topic === 'favorite product' && /\bmac(?:intosh)?\b.*\bipod\b.*\biphone\b/i.test(previous.reply)) {
    return ['macintosh', 'ipod', 'iphone']
  }
  const text = previous.reply + ' ' + (previous.followUp || '')
  return subjectMenus.find(menu => text.includes(menu.wording))?.topics
}

/** Recognise a written ordinal only as a complete answer. */
function getChoiceIndex(text, count = 3) {
  const choice = text.match(/^(?:(?:yes|yeah|no|nah|ok|okay|sure) )?(?:(?:ill (?:take|choose|pick|go with)|i (?:choose|pick|want|would choose)|lets go with) )?(?:(?:the|option|number|subject|topic|option number) )?(first|second|third|last|one|two|three)(?: (?:one|option|subject|topic))?(?: please)?$/)
  if (!choice) return null
  if (choice[1] === 'last') return count - 1
  if (['first', 'one'].includes(choice[1])) return 0
  if (['second', 'two'].includes(choice[1])) return 1
  return 2
}

const ordinalPhrases = ['first', 'second', 'third', 'last'].flatMap(word =>
  [word, word + ' one', 'the ' + word, 'the ' + word + ' one', 'option ' + word])
for (const name of ['one', 'two', 'three']) {
  ordinalPhrases.push('option ' + name, 'number ' + name)
}
const correctionPhrases = [
  ...intentByPhrase,
  ...ordinalPhrases.map(phrase => [phrase, phrase.includes('last') ? 'last' : getChoiceIndex(phrase)])
].map(([phrase, meaning]) => ({ phrase, meaning, words: phrase.split(' ') }))

/**
 * Check short phrases without guessing between tied meanings.
 */
function correctShortReply(text) {
  const normalised = normalise(text)
  const brief = withoutFillers(normalised)
  return findClosestPhrase(normalised, correctionPhrases) ||
    (brief !== normalised ? findClosestPhrase(brief, correctionPhrases) : null)
}

const productList = new Intl.ListFormat('en-GB', { type: 'disjunction' })
const productChoicePrompts = {
  positive: 'Which one would you like to start with?',
  neutral: 'Which one should we talk about first?',
  negative: 'Pick one to start with.'
}

/**
 * Build a prompt and remember products in display order.
 */
function offerProductChoices(productChoices, mood) {
  const list = productList.format(productChoices.map((choice, index) => `${index + 1}. ${choice.label}`))
  const prompt = productChoicePrompts[getReplyTone(mood)]
  return { reply: 'We can talk about ' + list + '. ' + prompt, productChoices }
}

/**
 * Ask for clarification while keeping the current choices available.
 */
function clarifyShortReply(mood, previous) {
  if (previous.productChoices) return offerProductChoices(previous.productChoices, mood)
  const linked = followUps[previous.topic]
  const question = previous.offeredTopic
    ? previous.followUp || (linked?.next === previous.offeredTopic ? linked.question : undefined)
    : undefined
  return {
    topic: previous.topic,
    reply: pickRandom(shortReplies.confused[getReplyTone(mood)]),
    followUp: question,
    offeredTopic: previous.offeredTopic,
    topicChoices: previous.reply || previous.topicChoices ? getSubjectChoices(previous) : undefined,
    detailGiven: previous.detailGiven,
    ideaArea: previous.ideaArea
  }
}

const openQuestions = {
  positive: ["Say 'tell me more' to explore this further, or pick the Macintosh, Apple or design.", "Let's keep exploring. Say 'tell me more' or choose the Macintosh, Apple or design."],
  neutral: ["Say 'tell me more' to stay on this subject, or choose the Macintosh, Apple or design.", "We can continue with this subject or switch to the Macintosh, Apple or design."],
  negative: ["Be specific. Say 'tell me more' or pick the Macintosh, Apple or design.", "Keep it moving. Say 'tell me more' or choose the Macintosh, Apple or design."]
}
const quietTopics = new Set(['no-response', 'double-no-response'])

function hasHistoricalRedirect(topic) {
  return followUps[topic]?.historicalRedirect === true
}

/**
 * Add one optional question after a factual reply. A linked question records
 * its destination so the next short answer can continue the conversation.
 */
function withFollowUp(turn, mood, previous = {}) {
  const { topic, reply } = turn
  if (!topic || isSocialTopic(topic) || quietTopics.has(topic) || reply.includes('?')) {
    return turn
  }

  const linked = followUps[topic]
  // Keep the historical destination even when the user rephrases the question.
  if (linked && (hasHistoricalRedirect(topic) || linked.question !== previous.followUp)) {
    return { ...turn, followUp: linked.question, offeredTopic: linked.next }
  }

  const questions = openQuestions[getReplyTone(mood)]
  const choices = questions.filter(question => question !== previous.followUp)
  return { ...turn, followUp: pickRandom(choices) }
}

/**
 * Resolve a complete short answer against the last offer or menu.
 * @param {string} text User message.
 * @param {number} mood Score before this turn.
 * @param {object} previous Last turn.
 * @returns {object|null} Reply with context, or null to continue topic matching.
 */
function shortReply(text, mood, previous) {
  const normalised = normalise(text)
  const trimmed = text.trim()
  const numericAnswer = /^[+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)[.!?…]*$/.test(trimmed)
  const tone = getReplyTone(mood)
  const intent = getShortIntent(normalised)
  const products = previous.productChoices
  if (products) {
    const digit = trimmed.match(/^(\d+)[.!?…]*$/)
    if (numericAnswer && !digit) return offerProductChoices(products, mood)
    const index = digit ? Number(digit[1]) - 1 : getChoiceIndex(normalised, products.length)
    const product = index === null ? pickProductChoice(normalised, products) : products[index]
    if (product?.topic) {
      const topic = product.topic
      return withFollowUp({ topic, reply: pickTopicReply(conversation[topic], mood) }, mood, previous)
    }
    if (product?.ambiguous || index !== null || ['yes', 'okay', 'more', 'why', 'confused', 'unsure', 'resume'].includes(intent)) {
      return offerProductChoices(products, mood)
    }
  }
  if (numericAnswer) {
    const clarification = clarifyShortReply(mood, previous)
    const reply = clarification.followUp ? 'Please answer yes or no.' : 'Give me a topic or ask me a question.'
    return { ...clarification, reply }
  }
  const choices = getSubjectChoices(previous)
  const choiceIndex = getChoiceIndex(normalised, choices?.length)
  if (choiceIndex !== null && choices) {
    const topic = choices[choiceIndex]
    if (topic) return withFollowUp({ topic, reply: pickTopicReply(conversation[topic], mood) }, mood, previous)
    return clarifyShortReply(mood, previous)
  }
  if (choiceIndex !== null && !choices && /\b(one|option|subject|topic|first|second|third|last)\b/.test(normalised)) {
    return clarifyShortReply(mood, previous)
  }
  if (!intent) return null
  if (intent === 'confused') return clarifyShortReply(mood, previous)

  const options = shortReplies[intent][tone]
  const alternatives = options.filter(line => line !== previous.reply)
  const reply = pickRandom(alternatives.length ? alternatives : options)
  const topic = previous.topic
  const followUp = followUps[topic]

  if (intent === 'no') return { reply }
  if (intent === 'resume') {
    // Acknowledging a pause is not consent to an outstanding offer.
    return { topic, reply, offeredTopic: previous.offeredTopic, topicChoices: choices, detailGiven: previous.detailGiven, ideaArea: previous.ideaArea }
  }
  if (intent === 'unsure' && previous.offeredTopic && !choices && followUp?.next !== previous.offeredTopic) {
    return clarifyShortReply(mood, previous)
  }
  if (intent === 'unsure' && choices) {
    const offered = choices[0]
    if (offered === 'macintosh') return { reply, offeredTopic: offered }
    const recommendation = {
      positive: "Let's start with Apple. Want to hear about it?",
      neutral: "I suggest Apple. Shall I tell you about it?",
      negative: "Start with Apple. Want to hear about it?"
    }
    return { reply: recommendation[tone], offeredTopic: offered }
  }
  if (intent === 'unsure' && !followUp) return { reply, offeredTopic: 'macintosh' }

  // A direct answer accepts only the most recent offer.
  if (previous.offeredTopic && ['yes', 'okay', 'more'].includes(intent)) {
    const offered = previous.offeredTopic
    return withFollowUp({ topic: offered, reply: pickTopicReply(conversation[offered], mood) }, mood, previous)
  }
  // "Yes" by itself does not select one of several displayed options.
  if (intent === 'yes' && choices) return { reply }
  if (previous.ideaArea && ['more', 'why', 'really', 'interesting', 'unsure'].includes(intent)) {
    const lead = {
      positive: "The next step is finding out whether the idea helps someone.",
      neutral: "Start by testing the idea with someone who has that problem.",
      negative: "An idea alone proves nothing. Test the simplest version first."
    }
    return { topic: 'idea feedback', reply: lead[tone] + ' ' + followUps['idea feedback'].question,
      offeredTopic: 'prototype', ideaArea: previous.ideaArea }
  }

  if ((intent === 'interesting' || intent === 'unsure') && followUp) {
    const lead = { positive: "Let's follow that thread.", neutral: 'All right.', negative: 'Pick one thing.' }
    return { topic, reply: lead[tone] + ' ' + followUp.question, offeredTopic: followUp.next, detailGiven: previous.detailGiven }
  }

  if (['why', 'really', 'more', 'yes'].includes(intent) && topic && !isSocialTopic(topic)) {
    if (followUp?.detail && !previous.detailGiven) {
      return withFollowUp({
        topic,
        reply: pickRandom(introductions[tone]) + ' ' + followUp.detail,
        detailGiven: true
      }, mood, previous)
    }
    // With no authored reason, ask which point they mean instead of inventing a motive.
    if (intent !== 'why') {
      return withFollowUp({
        topic,
        reply: pickTopicReply(conversation[topic], mood, previous.reply),
        detailGiven: previous.detailGiven
      }, mood, previous)
    }
    if (followUp) {
      // No authored explanation: offer a real related subject instead of bluffing.
      const lead = { positive: "Let's look at a related detail.", neutral: "I can go into a related topic.", negative: "Let's get to a specific subject." }
      return { topic, reply: lead[tone] + ' ' + followUp.question, offeredTopic: followUp.next, detailGiven: previous.detailGiven }
    }
  }

  return { topic, reply, detailGiven: previous.detailGiven }
}

module.exports = {
  pickRandom, pickTopicReply, shortReply, correctShortReply, clarifyShortReply,
  withFollowUp, offerProductChoices, hasHistoricalRedirect, isSocialTopic
}

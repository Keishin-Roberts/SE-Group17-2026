const conversation = require('./data/conversation.json')
const productNames = require('./data/apple-product-names.json')
const { findClosestPhrase } = require('./spelling')

const explicitComparison = /\b(?:compare[sd]?|comparing|comparisons?|contrast|versus|vs|v|against|differ(?:s|ent|ence|ences)?|similarit(?:y|ies)|better|best|prefer(?:red)?|pros and cons|trade[- ]?offs?|side[- ]by[- ]side|stack up|head[- ]to[- ]head|choose between|pick between|decide between|relative to|faster than|which (?:one |would you )?recommend|have in common|apart)\b/i
const listSeparator = /[,;&/]|\b(?:and|or|plus|as well as|along with|together with|rather than|instead of|as opposed to)\b/i
const nameBoundary = /\b(?:and|or|versus|vs|against|compare)\b/i
const clausePunctuation = /[.,;:!?/&]/
const maxChoices = 3

// Conversation keywords also include clues that do not name a product.
const generalClues = new Set([
  'smartphone', 'tablet', 'laptop', 'notebook', 'television', 'tv', 'apps', 'developers',
  'third party apps', 'stylus', 'cloud', 'sync', 'store', 'envelope', 'aqua', 'pixels',
  'screen resolution', 'video call', 'video calling', 'voice assistant', 'last keynote',
  'click wheel', 'scroll wheel', 'music industry', 'record labels', 'music store', 'piracy',
  'napster', 'motorola', 'tony fadell', 'bondi blue', 'colorful computers', 'candy colors',
  'first computer', 'west coast computer faire', 'thinnest laptop'
])

const productModels = {
  'modern iphone': [
    'iPhone XS Max', 'iPhone 12 mini', 'iPhone 13 mini',
    ...['6', '6s', '7', '8', '14', '15', '16'].map(model => 'iPhone ' + model + ' Plus'),
    ...[11, 12, 13, 14, 15, 16, 17, 18].flatMap(model => ['iPhone ' + model + ' Pro', 'iPhone ' + model + ' Pro Max'])
  ],
  'apple watch': [
    'Apple Watch SE', 'Apple Watch Ultra', 'Apple Watch Ultra 2', 'Apple Watch Ultra 3', 'Apple Watch Ultra 4',
    ...Array.from({ length: 12 }, (_, index) => 'Apple Watch Series ' + (index + 1))
  ],
  'airpods': [
    'AirPods Pro 2', 'AirPods Pro 3',
    ...Array.from({ length: 5 }, (_, index) => 'AirPods ' + (index + 1))
  ]
}

function productTokens(text) {
  return Array.from(text.matchAll(/[a-z0-9]+(?:\s*\+)?/gi), match => ({
    word: match[0].toLowerCase().replace(/\s/g, ''),
    start: match.index,
    end: match.index + match[0].length
  }))
}

function productLabel(topic, keyword) {
  if (topic === 'modern iphone') {
    const model = keyword.match(/^iphone\s*(\d+[a-z]?|x[rs]?|ten|se|air|duo)$/)?.[1]
    if (model === 'ten' || model === '10') return 'iPhone X'
    if (model === 'air') return 'iPhone Air'
    if (model === 'duo') return 'iPhone Duo'
    if (model) return 'iPhone ' + (/^(?:x[rs]?|se)$/.test(model) ? model.toUpperCase() : model)
  }
  if (['ios', 'later ios'].includes(topic)) {
    const version = keyword.match(/^(?:ios|iphone os)\s*(\d+)$/)?.[1]
    if (version) return 'iOS ' + version
  }
  if (topic === 'later ipad' && /^ipad /.test(keyword)) {
    return 'iPad ' + keyword.slice(5).replace(/^air$/, 'Air').replace(/^a16$/, 'A16')
  }
  if (topic === 'apple silicon' && /^m\d chip$/.test(keyword)) return keyword[0].toUpperCase() + keyword.slice(1)
  const variants = {
    'airpods pro': 'AirPods Pro',
    'airpods max': 'AirPods Max',
    'homepod mini': 'HomePod mini',
    'apple news+': 'Apple News+',
    'apple news plus': 'Apple News+',
    'apple tv 4k': 'Apple TV 4K',
    'apple tv hd': 'Apple TV HD',
    'apple tv 3rd generation': 'third-generation Apple TV',
    'apple tv third generation': 'third-generation Apple TV',
    'apple tv 3rd gen': 'third-generation Apple TV',
    'apple tv 4th generation': 'fourth-generation Apple TV',
    'apple tv fourth generation': 'fourth-generation Apple TV',
    'apple tv 4th gen': 'fourth-generation Apple TV',
    'logic pro x': 'Logic Pro X',
    '12 inch macbook': '12-inch MacBook',
    '12-inch macbook': '12-inch MacBook',
    'retina macbook': '12-inch MacBook',
    'macbook retina': '12-inch MacBook',
    'studio display': 'Studio Display',
    'apple studio display': 'Studio Display',
    'studio display xdr': 'Studio Display XDR',
    'pro display xdr': 'Pro Display XDR',
    'apple pages': 'Pages',
    'pages app': 'Pages',
    'apple numbers': 'Numbers',
    'numbers app': 'Numbers',
    'keynote app': 'Keynote',
    'apple keynote': 'Keynote',
    'keynote software': 'Keynote',
    'imovie': 'iMovie',
    'iphoto': 'iPhoto',
    'garageband': 'GarageBand',
    'garage band': 'GarageBand',
    'idvd': 'iDVD',
    'iweb': 'iWeb'
  }
  return variants[keyword] || productNames[topic]
}

const exactAliases = new Map()
const aliasesByShape = new Map()
const knownKeywords = new Set(Object.values(conversation).flatMap(entry => entry.keywords))

function shape(words) {
  // Spell-check names without changing a model or software version number.
  return words.length + ':' + (words.join(' ').match(/\d+/g) || []).join(',')
}

function addAlias(keyword, topic, label) {
  const words = productTokens(keyword).map(token => token.word)
  const phrase = words.join(' ')
  if (exactAliases.has(phrase)) return
  const candidate = { phrase, words, meaning: topic + ':' + label, keyword, topic, label }
  exactAliases.set(phrase, candidate)
  const key = shape(words)
  if (!aliasesByShape.has(key)) aliasesByShape.set(key, [])
  aliasesByShape.get(key).push(candidate)
}

for (const topic of Object.keys(productNames)) {
  for (const keyword of conversation[topic].keywords) {
    if (!generalClues.has(keyword) && !/^(?:\d|how |when |what |tell me |why )/.test(keyword)) {
      addAlias(keyword, topic, productLabel(topic, keyword))
    } else if (/^12[- ]inch macbook$/.test(keyword)) {
      addAlias(keyword, topic, '12-inch MacBook')
    }
  }
}
for (const [topic, labels] of Object.entries(productModels)) {
  for (const label of labels) {
    const keyword = label.toLowerCase()
    addAlias(keyword, topic, label)
    addAlias(keyword.replace(/ /g, ''), topic, label)
  }
}
const maxAliasWords = Math.max(...Array.from(exactAliases.values(), candidate => candidate.words.length))

function findAlias(message, tokens, start, correct = false, minWords = 1) {
  const first = tokens[start]
  for (let count = Math.min(maxAliasWords, tokens.length - start); count >= minWords; count--) {
    const end = tokens[start + count - 1].end
    if (clausePunctuation.test(message.slice(first.end, end))) continue
    const words = tokens.slice(start, start + count).map(token => token.word)
    const typedText = words.join(' ')
    if (correct && (knownKeywords.has(typedText) || nameBoundary.test(typedText) || explicitComparison.test(typedText))) continue
    const correction = correct && findClosestPhrase(typedText, aliasesByShape.get(shape(words)) || [])
    const candidate = correct
      ? exactAliases.get(correction?.phrase)
      : exactAliases.get(typedText) || (typedText.endsWith('s') && exactAliases.get(typedText.slice(0, -1)))
    if (candidate) return { ...candidate, start: first.start, end, count, typedText, corrected: correct }
  }
  return null
}

function findProducts(message) {
  const tokens = productTokens(message)
  const matches = []
  for (let index = 0; index < tokens.length;) {
    const exact = findAlias(message, tokens, index)
    const match = findAlias(message, tokens, index, true, (exact?.count || 0) + 1) || exact
    if (match) matches.push(match)
    index += match?.count || 1
  }
  return matches
}

/**
 * Extract distinct products in the order the user named them.
 * @param {string} message User question.
 * @returns {Array<{label: string, topic: string}>|null} Menu or null for a single topic.
 */
function getProductChoices(message) {
  const explicit = explicitComparison.test(message)
  if (!explicit && !listSeparator.test(message)) return null
  const matches = findProducts(message)
  if (!explicit && !matches.some((match, index) =>
    index > 0 && listSeparator.test(message.slice(matches[index - 1].end, match.start)))) return null
  const choices = matches.filter((match, index) => matches.findIndex(other => other.label === match.label) === index)
    .map(({ label, topic }) => ({ label, topic }))
  return choices.length >= 2 ? choices.slice(0, maxChoices) : null
}

/**
 * Match a reply to a displayed choice. Flag a family that fits several models.
 */
function pickProductChoice(text, choices) {
  const name = text.replace(/^(?:(?:i (?:pick|choose|want)|(?:ill|lets) (?:take|go with)|id like|tell me about|go with) )?(?:the )?/, '')
    .replace(/ please$/, '')
  const displayed = choices.find(choice => choice.label.toLowerCase() === name)
  if (displayed) return displayed
  const matches = findProducts(name)
  if (matches.length !== 1 || matches[0].start !== 0 || matches[0].end !== name.length) return null
  const product = matches[0]
  const exact = choices.find(choice => choice.label === product.label)
  if (exact) return exact
  const family = choices.filter(choice => choice.label.toLowerCase().startsWith(product.label.toLowerCase() + ' '))
  if (family.length === 1) return family[0]
  return family.length > 1 ? { ambiguous: true } : null
}

/**
 * Return one product match when it adds detail to the keyword match.
 */
function findProductMatch(message, matchedKeyword) {
  if (message === matchedKeyword) return null
  const matches = findProducts(message).filter(match =>
    !matchedKeyword || match.typedText.startsWith(matchedKeyword + ' '))
  return matches.length === 1 ? matches[0] : null
}

module.exports = { getProductChoices, pickProductChoice, findProductMatch }

const iphoneTopics = ['iphone', 'iphone launch', 'iphone 3g', 'iphone 3gs', 'iphone 4', 'iphone 4s', 'modern iphone']
const ipadTopics = ['ipad', 'ipad 2', 'ipad pro', 'later ipad']
const mobileDevices = [...iphoneTopics, ...ipadTopics]
const macDevices = ['macintosh', 'laptop', 'macbook pro', 'macbook air', 'mac mini', 'mac pro', 'imac']
const iphoneSoftwareTopics = ['apple', 'ios', 'nextstep', ...mobileDevices]
const appleFeatureRules = [
  { topic: 'watchos', devices: ['apple watch'], phrase: /\bwatch\s?os\b/ },
  { topic: 'apple fitness plus', devices: ['apple watch'], phrase: /\bfitness(?:\+(?!\w)|\s+plus\b)/ },
  { topic: 'visionos', devices: ['vision pro'], phrase: /\bvision\s?os\b/ },
  { topic: 'tvos', devices: ['apple tv', 'later apple tv'], phrase: /\btv\s?os\b/ },
  { topic: 'facetime', devices: mobileDevices, phrase: /\bfacetime\b/ },
  { topic: 'iphone usb c', devices: iphoneTopics, phrase: /\busb[-‑–\s]+c\b/ },
  { topic: 'face id', devices: mobileDevices, phrase: /\bface\s?id\b/ },
  { topic: 'touch id', devices: mobileDevices, phrase: /\btouch\s?id\b/ },
  { topic: 'apple pay', devices: [...mobileDevices, 'apple watch'], phrase: /\bapple\s?pay\b/ },
  { topic: 'apple tv plus', devices: ['apple tv', 'later apple tv'], phrase: /\bapple\s?tv(?:\+(?!\w)|\s+(?:plus|subscription|streaming)\b)/ },
  { topic: 'airtag', devices: mobileDevices, phrase: /\bair\s?tags?\b/ },
  { topic: 'airpods', devices: mobileDevices, phrase: /\bair\s?pods?\b/ },
  { topic: 'iphone magsafe', devices: iphoneTopics, phrase: /\bmagsafe\b/ },
  { topic: 'magsafe', devices: macDevices, phrase: /\bmagsafe\b/ },
  { topic: 'thunderbolt', devices: macDevices, phrase: /\bthunderbolt\b/ },
  { topic: 'macos', devices: [...macDevices, 'mac os x'], phrase: /\bmacos\b(?!\s+x\b)/ },
  { topic: 'ios 5', devices: iphoneSoftwareTopics, phrase: /\bios\s*(?:version\s+)?5\b/ },
  { topic: 'later ios', devices: iphoneSoftwareTopics, phrase: /\bios\s*(?:version\s+)?(?:[6-9]|1[0-8]|2[67])\b/ },
  { topic: 'ios', devices: ['apple', 'iphone', 'iphone launch'], phrase: /\bios\b/ }
]
const chipCompatibleTopics = [
  'apple', 'apple silicon', 'intel', 'macintosh', 'macbook air', 'macbook pro', 'mac mini',
  'mac pro', 'laptop', 'imac', 'mac studio', 'ipad pro', 'later ipad'
]

function matchAppleProduct(text, matchedTopic) {
  if (matchedTopic === 'apple one' && /\b(?:woz|wozniak|1976|circuit board)\b/.test(text) &&
      !/\b(?:subscription|bundle)\b/.test(text)) return 'apple 1'

  // Prefer a named feature, service or accessory to the device it works with.
  const feature = appleFeatureRules.find(rule =>
    rule.devices.includes(matchedTopic) && rule.phrase.test(text))
  if (feature) return feature.topic

  const asksAboutSoftware = /\b(?:operating system|os|software)\b/.test(text)
  const mentionsNext = /\b(?:nextstep|next|unix|objective-c)\b/.test(text)
  if (asksAboutSoftware && !mentionsNext) {
    if (['iphone', 'iphone launch', 'iphone 3g', 'iphone 3gs', 'iphone 4', 'nextstep'].includes(matchedTopic) &&
        /\biphones?\b/.test(text)) return 'ios'
    if (['macintosh', 'nextstep'].includes(matchedTopic) && /\b(?:mac|macintosh)\b/.test(text)) {
      return /\b(?:original|first|1984|classic)\b/.test(text) ? 'classic mac os' : 'mac os x'
    }
  }

  if (matchedTopic !== null && !chipCompatibleTopics.includes(matchedTopic)) return null

  // Short labels can name car models and roads. Accept a bare chip question,
  // or require Apple hardware or processor context in a longer message.
  const chipOnly = /^(?:(?:what is|what's|tell me about|explain)\s+(?:the\s+)?)?(?:m[1-6](?:\s+(?:pro|max|ultra))?|m[-\s]series)[?.!]*$/
  if (chipOnly.test(text)) return 'apple silicon'

  const chipName = /\b(?:m[1-6]|m[-\s]series)\b/
  const hardware = /\b(?:apple|macs?|macintosh|macbooks?|imacs?|ipads?|chips?|processors?|cpus?|silicon)\b/
  const transport = /\b(?:motorways?|highways?|freeways?|junctions?|bmw)\b/
  if (chipName.test(text) && hardware.test(text) && !transport.test(text)) return 'apple silicon'

  return null
}

/**
 * Use context to refine a keyword match without replacing an unrelated topic.
 * @param {string} message User text.
 * @param {string|null} matchedTopic Existing keyword match.
 * @returns {string|null} Recognised topic or null if the evidence is insufficient.
 */
function matchIntent(message, matchedTopic) {
  const text = message.toLowerCase()
  const appleProduct = matchAppleProduct(text, matchedTopic)
  if (appleProduct) return appleProduct

  // NeXT can appear alongside Apple. Require a founding verb close to "next";
  // the word "next" alone is not enough to identify the company.
  const startsNextCompany = /\b(?:start|started|found|founded|create|created)\s+(?:(?:a|the)\s+company\s+(?:called\s+)?)?next\b/.test(text)
  if (startsNextCompany && (matchedTopic === null || ['apple', 'fired', 'next'].includes(matchedTopic))) {
    return 'next'
  }
  const asksInternetOrigin = /\binternet\b/.test(text) &&
    /\b(invent|invented|invention|create|created|creator|built|build)\b/.test(text) &&
    !/\b(web|website|websites)\b/.test(text)
  if (asksInternetOrigin &&
      (matchedTopic === null || ['world wide web', 'internet origins'].includes(matchedTopic))) {
    return 'internet origins'
  }

  // Distinguish questions about Jobs's age or date at death from his birth date.
  const asksAboutHisDeath = /\b(you|steve jobs)\b/.test(text) &&
    /\b(die|died|death|pass away|passed away)\b/.test(text) &&
    /\b(when|date|how old|what age)\b/.test(text)
  if (asksAboutHisDeath &&
      (matchedTopic === null || ['birth', 'death', 'death facts'].includes(matchedTopic))) {
    return 'death facts'
  }

  const mentionsPerson = /\b(you|your|yourself|steve|jobs|he|him)\b/.test(text)
  const fame = /\b(famous|fame|popular|popularity|influential|celebrated|well[- ]known|known|recognised|recognized)\b/.test(text)
  const peopleKnow = /\b(people|everyone|world)\b/.test(text) && /\b(know|recognise|recognize|heard)\b/.test(text)
  const achievement = /\b(achieve|achieved|achievement|achievements|accomplish|accomplished|accomplishment|contribute|contributed|contribution|contributions)\b/.test(text)
  const creationQuestion = /\b(what|which)\b/.test(text) && /\b(invent|invented|create|created|build|built|make|made)\b/.test(text)
  const influenceQuestion = /\b(influence|influenced|change|changed|shape|shaped|transform|transformed)\b/.test(text) &&
    /\b(technology|computing|computers|industry|world)\b/.test(text)

  // Do not replace a specifically matched product or person with a general answer.
  if (mentionsPerson && (fame || peopleKnow || achievement || creationQuestion || influenceQuestion) &&
      (matchedTopic === null || ['identity', 'recognition'].includes(matchedTopic) ||
       (matchedTopic === 'apple' && achievement))) {
    return 'recognition'
  }

  const identityQuestion = /\bwho\b/.test(text) &&
    (/\b(who (?:are|were) you|who (?:is|was) steve jobs)\b/.test(text))
  if (identityQuestion && (matchedTopic === null || matchedTopic === 'identity')) {
    return 'identity'
  }

  const meeting = /\b(meet|meeting|met|introduced)\b/.test(text)
  const wozniak = /\b(woz|wozniak)\b/.test(text)
  if (meeting && wozniak &&
      (matchedTopic === null || ['wozniak', 'meeting wozniak'].includes(matchedTopic))) {
    return 'meeting wozniak'
  }

  const apple = /\bapple\b/.test(text)
  const founding = /\b(found|founded|founding|started|start|created|create|established)\b/.test(text)
  if (apple && founding && (matchedTopic === null || ['apple', 'founding apple'].includes(matchedTopic))) {
    return 'founding apple'
  }

  // A return question can also mention leaving; handle the return first.
  const returnToApple = /\b(return|returned|rejoin|rejoined|came back|come back|coming back|get back|went back|go back)\b/.test(text)
  if (apple && mentionsPerson && returnToApple &&
      (matchedTopic === null || ['apple', 'coming back', 'fired'].includes(matchedTopic))) {
    return 'coming back'
  }

  const resignation = /\b(resign|resigned|resignation|retire|retired|step down|stepped down)\b/.test(text)
  if (apple && mentionsPerson && resignation &&
      (matchedTopic === null || ['apple', 'resignation'].includes(matchedTopic))) {
    return 'resignation'
  }

  const departure = /\b(leave|left|leaving|ousted|fire|fired|dismiss|dismissed|removed)\b/.test(text)
  const laterResignation = /\b(2011|resign|resigned|resignation|retire|retired)\b/.test(text)
  if (apple && departure && !laterResignation &&
      (matchedTopic === null || ['apple', 'fired'].includes(matchedTopic))) {
    return 'fired'
  }

  const iphone = /\biphone\b/.test(text)
  const launch = /\b(announced|announce|introduced|introduce|launched|launch|released|release|unveiled|unveil|revealed|reveal)\b/.test(text) ||
    (/\b(when|first)\b/.test(text) && /\b(show|showed|shown)\b/.test(text))
  if (iphone && launch && (matchedTopic === null || ['iphone', 'iphone launch'].includes(matchedTopic))) {
    return 'iphone launch'
  }

  const asksToTest = /\b(test|testing|validate|validation)\b/.test(text)
  const hasConcept = /\b(idea|ideas|concept|concepts|product|prototype|prototypes)\b/.test(text)
  const wantsNewIdea = /\b(suggest|suggestion|brainstorm|inspire|give)\b/.test(text)
  if (asksToTest && hasConcept && !wantsNewIdea &&
      (matchedTopic === null || ['prototype', 'idea feedback'].includes(matchedTopic))) {
    return 'prototype'
  }

  const asksForFeedback = /\b(think|feedback|opinion|review|assess)\b/.test(text)
  const hasOwnIdea = /\b(my|our|this)\b/.test(text) && /\b(idea|concept)\b/.test(text)
  if (asksForFeedback && hasOwnIdea && !wantsNewIdea &&
      (matchedTopic === null || matchedTopic === 'idea feedback')) {
    return 'idea feedback'
  }

  return matchScoredIntent(text, matchedTopic)
}

// Each clue group adds one point, even if several of its words are present.
const intentRules = [
    {
      topic: 'recognition',
      compatible: ['identity', 'recognition'],
      required: /\b(you|your|yourself|steve jobs)\b/,
      clues: [
        /\b(people|public|world|everyone|others)\b/,
        /\b(remember|remembered|remembering|recognise|recognize|know|heard)\b/,
        /\b(work|impact|impactful|legacy|contribution|contributions|success|successful|achievements)\b/
      ],
      minimum: 2
    },
    {
      topic: 'founding apple',
      compatible: ['apple', 'founding apple'],
      required: /\bapple\b/,
      clues: [
        /\b(company|business|firm)\b/,
        /\b(begin|began|begun|beginnings|origins|origin|started|start|established|establish)\b/,
        /\b(how|when|who|where)\b/
      ],
      minimum: 2
    },
    {
      topic: 'iphone launch',
      compatible: ['iphone', 'iphone launch', 'customers'],
      required: /\biphone\b/,
      must: /\b(show|shown|showed|appear|appeared|available|debut|debuted|presentation|presented)\b/,
      clues: [
        /\b(first|original|initially|initial)\b/,
        /\b(public|world|customers|people|market)\b/,
        /\b(show|shown|showed|appear|appeared|available|debut|debuted|presentation|presented)\b/
      ],
      minimum: 2
    },
    {
      topic: 'meeting wozniak',
      compatible: ['wozniak', 'meeting wozniak'],
      required: /\b(woz|wozniak)\b/,
      clues: [
        /\b(you|your|jobs|steve)\b/,
        /\b(friendship|partnership|relationship|collaboration)\b/,
        /\b(begin|began|start|started|first|origins|origin)\b/
      ],
      minimum: 3
    },
    {
      topic: 'prototype',
      compatible: ['prototype', 'idea feedback', 'customers'],
      required: /\b(idea|concept|product|prototype)\b/,
      must: /\b(try|trial|check|evaluate)\b|\b(?:whether|if)\b[^.!?]*\bworks\b/,
      clues: [
        /\b(try|trial|check|evaluate|works|working)\b/,
        /\b(early|before|first|simple|initial|users|people|customers)\b/,
        /\b(my|our|this|i|we)\b/
      ],
      minimum: 2
    },
    {
      topic: 'coming back',
      compatible: ['apple', 'coming back'],
      required: /\bapple\b/,
      must: /\b(back|return|returned|rejoin|rejoined)\b/,
      clues: [
        /\b(you|your|steve|jobs)\b/,
        /\b(back|return|returned|rejoin|rejoined)\b/,
        /\b(how|when|why|after|again)\b/
      ],
      minimum: 2
    },
    {
      topic: 'dropping out',
      compatible: ['reed college', 'dropping out'],
      required: /\b(reed|college|university)\b/,
      must: /\b(left|leave|leaving|quit|quitting|without graduating)\b/,
      clues: [
        /\b(you|your|steve|jobs)\b/,
        /\b(left|leave|leaving|quit|quitting|without graduating)\b/,
        /\b(course|classes|school|studies|study|college|university|reed)\b/
      ],
      minimum: 3
    },
    {
      topic: 'apple name',
      compatible: ['apple', 'apple name'],
      required: /\bapple\b/,
      must: /\b(name|named|call|called)\b/,
      clues: [
        /\b(name|named|call|called)\b/,
        /\b(company|business|firm)\b/,
        /\b(why|how|where|what)\b/
      ],
      minimum: 3
    },
    {
      topic: 'childhood',
      compatible: ['childhood'],
      required: /\b(grow up|grew up|raised)\b/,
      clues: [
        /\b(grow up|grew up|raised)\b/,
        /\b(you|your|steve|jobs)\b/,
        /\b(where|how|when)\b/
      ],
      minimum: 3
    },
    {
      topic: 'buying pixar',
      compatible: ['pixar', 'buying pixar'],
      required: /\bpixar\b/,
      must: /\b(buy|bought|purchase|purchased|acquire|acquired)\b/,
      clues: [
        /\b(buy|bought|purchase|purchased|acquire|acquired)\b/,
        /\b(you|your|steve|jobs)\b/,
        /\b(why|when|how|lucasfilm)\b/
      ],
      minimum: 2
    },
    {
      topic: 'sushi',
      compatible: ['diet', 'sushi'],
      required: /\b(food|meal|dish|thing to eat)\b/,
      must: /\b(favourite|favorite|like best|enjoy most)\b/,
      clues: [
        /\b(favourite|favorite|like best|enjoy most)\b/,
        /\b(food|meal|dish|thing to eat)\b/,
        /\b(you|your|steve|jobs)\b/
      ],
      minimum: 3
    }
]

/**
 * Choose a unique top score among eligible rules. Ties return no match.
 */
function matchScoredIntent(text, matchedTopic) {
  const candidates = intentRules
    .filter(rule => (matchedTopic === null || rule.compatible.includes(matchedTopic)) && rule.required.test(text) && (!rule.must || rule.must.test(text)))
    .map(rule => ({ topic: rule.topic, score: rule.clues.filter(clue => clue.test(text)).length, minimum: rule.minimum }))
    .filter(candidate => candidate.score >= candidate.minimum)
    .sort((a, b) => b.score - a.score)

  if (candidates.length === 0 || (candidates[1] && candidates[0].score === candidates[1].score)) return null
  return candidates[0].topic
}

/**
 * Distinguish a request for a new idea from a question about an existing one.
 */
function wantsIdea(message) {
  const text = message.toLowerCase().trim()
  // "Give me an idea of when..." asks for information, not a new idea.
  if (/\b(?:give|show|tell)\s+me\s+an?\s+idea\s+of\s+(?:when|how|why|what|who|where)\b/.test(text)) {
    return false
  }
  if (/\bsuggest\s+(?:which|whether)\b/.test(text)) return false
  return /^ideas?[?.!]*$/.test(text) ||
    /^(?:an? |any )?ideas? for\b/.test(text) ||
    /\b(any ideas?|inspire me|brainstorm|suggest(?:ion)?s?|what should i (?:build|make|create|design|start))\b/.test(text) ||
    /\b(tell|show) me (?:an? |some )?ideas?\b/.test(text) ||
    /\b(give|need|want|share|offer)\b[^.!?]*\bideas?\b/.test(text)
}

module.exports = { matchIntent, wantsIdea }

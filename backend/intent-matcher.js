// Recognise a few combinations of meaning that a single keyword cannot express.
// Return null when the words do not provide enough context.
function matchIntent(message, matchedTopic) {
  const text = message.toLowerCase()
  const asksInternetOrigin = /\binternet\b/.test(text) &&
    /\b(invent|invented|invention|create|created|creator|built|build)\b/.test(text) &&
    !/\b(web|website|websites)\b/.test(text)
  if (asksInternetOrigin &&
      (matchedTopic === null || ['world wide web', 'internet origins'].includes(matchedTopic))) {
    return 'internet origins'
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

  return null
}

// The word "idea" alone in a historical question is not a request for a new idea.
function wantsIdea(message) {
  const text = message.toLowerCase().trim()
  return /^ideas?[?.!]*$/.test(text) ||
    /^(?:an? |any )?ideas? for\b/.test(text) ||
    /\b(any ideas?|inspire me|brainstorm|suggest(?:ion)?s?|what should i (?:build|make|create|design|start))\b/.test(text) ||
    /\b(tell|show) me (?:an? |some )?ideas?\b/.test(text) ||
    /\b(give|need|want|share|offer)\b[^.!?]*\bideas?\b/.test(text)
}

module.exports = { matchIntent, wantsIdea }

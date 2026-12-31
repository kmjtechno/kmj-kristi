// Kristi AI v4.3 Hinglish Voice Intelligence Engine (Zero npm dependencies).
// Fixes Devanagari/Hinglish STT mishearings, wake-word stripping, KMJ vocabulary scoring, and natural Indian TTS formatting.

const DEVANAGARI_RE = /[\u0900-\u097F]/

const PHRASE_REPLACEMENTS = [
  // Wake words & brand ASR mishearings
  [/\b(?:christy|crispy|kristy|krishti|krishna\s+ai|kristie|kirsty)\b/gi, 'kristi'],
  [/क्रिस्टी\s*एआई|क्रिस्टी/g, 'kristi'],
  [/केएमजे\s*टेक्नो|के\s*एम\s*जे\s*टेक्नो|केजे\s*टेक्नो|के\s*जे\s*टेक्नो|\b(?:k\s*m\s*j|k\s*j|c\s*m\s*j)\s*techno\b|\bkjtechno\b/gi, 'kmjtechno'],
  [/केएमजे|के\s*एम\s*जे/g, 'kmj'],
  [/कोड\s*ब्रिज|कोडब्रिज|\bcode\s+bridge\b/gi, 'codebridge'],
  [/ओमनी\s*डेस्क|ओमनीडेस्क|\bomni\s+desk\b/gi, 'omnidesk'],
  [/सिने\s*कोर|सिनेकोर|\bcine\s+core\b/gi, 'cinecore'],

  // Multi-word Hindi/Devanagari commands -> canonical Hinglish
  [/नया\s+प्रोजेक्ट\s+बनाओ/g, 'naya project banao'],
  [/नया\s+प्रोजेक्ट/g, 'naya project'],
  [/सुबह\s+की\s+रिपोर्ट/g, 'subah ki report'],
  [/सब\s+कैसा\s+है/g, 'sab kaisa hai'],
  [/सब\s+प्रोजेक्ट्स?|सभी\s+प्रोजेक्ट्स?/g, 'sab projects'],
  [/याद\s+रखो|याद\s+रखना/g, 'yaad rakho'],
  [/क्या\s+याद\s+है/g, 'kya yaad hai'],
  [/ईमेल\s+भेजो|मेल\s+भेजो/g, 'email bhejo'],
  [/काम\s+बताओ/g, 'kaam batao'],
  [/देव\s+फ्लीट|डेव\s+फ्लीट|डेवलपमेंट\s+फ्लीट/g, 'dev fleet'],

  // Single-word Devanagari tech & action vocabulary
  [/सर्वर/g, 'server'],
  [/स्टेटस/g, 'status'],
  [/हेल्थ/g, 'health'],
  [/वाइटल्स/g, 'vitals'],
  [/सीपीयू/g, 'cpu'],
  [/रैम/g, 'ram'],
  [/डिस्क/g, 'disk'],
  [/वेबसाइट/g, 'website'],
  [/साइट/g, 'site'],
  [/एसएसएल/g, 'ssl'],
  [/सर्टिफिकेट/g, 'certificate'],
  [/सर्विसेज|सर्विस/g, 'services'],
  [/ब्रीफिंग|ब्रीफ/g, 'briefing'],
  [/रिपोर्ट/g, 'report'],
  [/इकोसिस्टम/g, 'ecosystem'],
  [/एसईओ/g, 'seo'],
  [/जीईओ/g, 'geo'],
  [/ऑडिट/g, 'audit'],
  [/चेक/g, 'check'],
  [/ग्रोथ/g, 'growth'],
  [/मार्केटिंग/g, 'marketing'],
  [/कैंपेन/g, 'campaign'],
  [/मेमोरी/g, 'memory'],
  [/अप्रूवल्स|अप्रूवल/g, 'approvals'],
  [/पेंडिंग/g, 'pending'],
  [/आउटबॉक्स/g, 'outbox'],
  [/ड्रीम/g, 'dream'],
  [/रूटीन्स|रूटीन/g, 'routines'],
  [/ब्लूप्रिंट्स|ब्लूप्रिंट/g, 'blueprints'],
  [/फैक्ट्री/g, 'factory'],
  [/प्रोजेक्ट/g, 'project'],
  [/सीआई/g, 'ci'],
  [/रिपेयर/g, 'repair'],
  [/फ्लीट/g, 'fleet'],
  [/मिशन/g, 'mission'],
  [/व्यापार/g, 'vyapar'],
  [/कमाई/g, 'kamai'],
  [/रुकावट/g, 'rukawat'],
  [/दिखाओ/g, 'dikhao'],
  [/बताओ/g, 'batao'],
  [/चलाओ/g, 'chalao'],
  [/बनाओ/g, 'banao'],
  [/करो/g, 'karo'],
]

const KMJ_KEYWORDS_RE = /\b(kristi|kmj|kmjtechno|codebridge|omnidesk|cinecore|server|status|briefing|ecosystem|seo|geo|audit|dev|fleet|ci|project|factory|blueprints|yaad|memory|approvals|pending|email|outbox|ssl|services|vitals|dream|routines)\b/gi

export function normalizeSpokenText(raw) {
  let text = String(raw ?? '').normalize('NFKC').trim()
  if (!text) return ''
  for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
    text = text.replace(pattern, replacement)
  }
  text = text.replace(/\s+/g, ' ').trim()
  // Strip leading wake-word when followed by an actual command/question
  const stripped = text.replace(/^(?:(?:hey|ok|okay|hi|hello|सुनो|अरे)\s+)?kristi(?:\s+ai)?[\s,:-]+(.+)$/i, '$1').trim()
  return stripped || text
}

export function pickBestTranscript(alternatives = []) {
  if (!Array.isArray(alternatives) || !alternatives.length) return { text: '', normalized: '', confidence: 0 }
  let best = null
  for (const alt of alternatives) {
    const raw = String(alt?.transcript ?? '').trim()
    if (!raw) continue
    const norm = normalizeSpokenText(raw)
    const conf = Number.isFinite(Number(alt?.confidence)) && Number(alt.confidence) > 0 ? Number(alt.confidence) : 0.7
    const kwHits = (norm.match(KMJ_KEYWORDS_RE) || []).length
    const score = conf + Math.min(0.35, kwHits * 0.12)
    if (!best || score > best.score) {
      best = { text: raw, normalized: norm, confidence: conf, score }
    }
  }
  return best || { text: '', normalized: '', confidence: 0 }
}

export function detectSpeechLang(text) {
  const s = String(text ?? '')
  const devChars = (s.match(/[\u0900-\u097F]/g) || []).length
  const latinChars = (s.match(/[A-Za-z]/g) || []).length
  // Use hi-IN only when text is primarily Devanagari; Roman Hinglish & English sound much clearer on en-IN voices!
  return devChars > latinChars ? 'hi-IN' : 'en-IN'
}

const MALE_VOICE_RE = /\b(male|man|boy|ravi|prabhat|hemant|madhur|rishi|arjun|kabir|rohan|rehaan|dev|aaditya|amit|raj|david|mark|george|daniel|alex|fred|aaron)\b/i
const INDIAN_FEMALE_VOICE_RE = /\b(swara|neerja|heera|kalpana|lekha|veena|aditi|kajal|raveena|isha|sangeeta|kavya|ananya|meera|priya|aashi|female|woman)\b|google\s*(हिन्दी|hindi|english\s*\(india\))/i

export function selectIndianFemaleVoice(voices = [], text = '', preferredLang = '') {
  const list = Array.isArray(voices) ? voices : []
  const detected = detectSpeechLang(text)
  const targetLang = preferredLang === 'hi-IN' ? 'hi-IN' : detected
  const norm = v => String(v?.lang || '').toLowerCase().replace('_', '-')
  const isMale = v => MALE_VOICE_RE.test(String(v?.name || ''))
  const isFemaleName = v => INDIAN_FEMALE_VOICE_RE.test(String(v?.name || ''))
  const isQuality = v => /natural|neural|online|google|microsoft/i.test(String(v?.name || ''))

  const exactIndian = list.filter(v => norm(v) === targetLang.toLowerCase())
  const anyIndian = list.filter(v => norm(v) === 'en-in' || norm(v) === 'hi-in')
  const langFamily = list.filter(v => norm(v).startsWith(targetLang.slice(0, 2).toLowerCase()))

  const pickFrom = pool =>
    pool.find(v => !isMale(v) && isFemaleName(v) && isQuality(v))
    || pool.find(v => !isMale(v) && isFemaleName(v))
    || pool.find(v => !isMale(v) && isQuality(v))
    || pool.find(v => !isMale(v))
    || null

  const voice = pickFrom(exactIndian)
    || pickFrom(anyIndian)
    || pickFrom(langFamily)
    || list.find(v => !isMale(v) && /female|woman|zira|samantha|aria|jenny|ava|emma/i.test(String(v?.name || '')))
    || exactIndian[0]
    || anyIndian[0]
    || null

  return { voice, lang: voice?.lang ? norm(voice) === 'hi-in' ? 'hi-IN' : (norm(voice) === 'en-in' ? 'en-IN' : targetLang) : targetLang }
}

export function prepareForSpeech(rawText, { maxChars = 420, preferredLang = '' } = {}) {
  let s = String(rawText ?? '')
  if (!s.trim()) return { speechText: '', chunks: [], lang: 'en-IN' }

  const detectedLang = preferredLang === 'hi-IN' ? 'hi-IN' : detectSpeechLang(s)
  const isHi = detectedLang === 'hi-IN'

  // 1. Make URLs human-speakable instead of spelling https://...
  s = s.replace(/https?:\/\/([a-z0-9.-]+)(?:\/[^\s)]*)?/gi, (_, host) => host.replace(/\./g, isHi ? ' डॉट ' : ' dot '))
  // 2. Strip markdown formatting, code fences, bullet symbols, arrows, commit hashes & UUIDs
  s = s.replace(/```[\s\S]*?```/g, ' code snippet ')
  s = s.replace(/`([^`]+)`/g, '$1')
  s = s.replace(/\b[a-f0-9]{12,40}\b/gi, '')
  s = s.replace(/[•*#_~>|[\]{}]/g, ' ')
  s = s.replace(/[·→←✅❌🚀⚡🛡️🧠💬]/g, ', ')
  // 3. Expand KMJ brand names, technical acronyms & units for crisp Indian pronunciation (never "KJ Techno")
  if (isHi) {
    s = s.replace(/\bkmj\s*[-_]?\s*techno\b/gi, 'के एम जे टेक्नो')
      .replace(/\bkmj\s*[-_]?\s*elite\b/gi, 'के एम जे एलीट')
      .replace(/\bkmj(?=[-_ \s]|$)/gi, 'के एम जे')
      .replace(/\bkristi\b/gi, 'क्रिस्टी')
      .replace(/\bcode\s*[-_]?\s*bridge\b/gi, 'कोड ब्रिज')
      .replace(/\bomni\s*[-_]?\s*desk\b/gi, 'ओमनी डेस्क')
      .replace(/\bcine\s*[-_]?\s*core\b/gi, 'सिने कोर')
      .replace(/\bcloud\s*[-_]?\s*os\b/gi, 'क्लाउड ओ एस')
      .replace(/\bmodel\s*[-_]?\s*fabric\b/gi, 'मॉडल फैब्रिक')
      .replace(/\bSEO\b/g, 'एस ई ओ')
      .replace(/\bGEO\b/g, 'जी ई ओ')
      .replace(/\bSSL\b/g, 'एस एस एल')
      .replace(/\bCPU\b/g, 'सी पी यू')
      .replace(/\bRAM\b/g, 'रैम')
      .replace(/\bAPI\b/g, 'ए पी आई')
      .replace(/\bVPS\b/g, 'वी पी एस')
      .replace(/\bPWA\b/g, 'पी डब्ल्यू ए')
      .replace(/\bCI\b/g, 'सी आई')
      .replace(/\bPR\b/g, 'पी आर')
      .replace(/\bAI\b/g, 'ए आई')
      .replace(/\bdot\s+com\b/gi, 'डॉट कॉम')
      .replace(/\b(\d+)\s*ms\b/gi, '$1 मिलीसेकंड')
      .replace(/(\d+)\s*%/g, '$1 प्रतिशत')
      .replace(/\b(\d+)\s*\/\s*100\b/g, '$1 में से 100')
  } else {
    s = s.replace(/\bkmj\s*[-_]?\s*techno\b/gi, 'K M J Techno')
      .replace(/\bkmj\s*[-_]?\s*elite\b/gi, 'K M J Elite')
      .replace(/\bkmj(?=[-_ \s]|$)/gi, 'K M J')
      .replace(/\bcode\s*[-_]?\s*bridge\b/gi, 'Code Bridge')
      .replace(/\bomni\s*[-_]?\s*desk\b/gi, 'Omni Desk')
      .replace(/\bcine\s*[-_]?\s*core\b/gi, 'Cine Core')
      .replace(/\bcloud\s*[-_]?\s*os\b/gi, 'Cloud O S')
      .replace(/\bmodel\s*[-_]?\s*fabric\b/gi, 'Model Fabric')
      .replace(/\bSEO\b/g, 'S E O')
      .replace(/\bGEO\b/g, 'G E O')
      .replace(/\bSSL\b/g, 'S S L')
      .replace(/\bCPU\b/g, 'C P U')
      .replace(/\bAPI\b/g, 'A P I')
      .replace(/\bVPS\b/g, 'V P S')
      .replace(/\bCI\b/g, 'C I')
      .replace(/\bPR\b/g, 'P R')
      .replace(/\b(\d+)\s*ms\b/gi, '$1 milliseconds')
      .replace(/(\d+)\s*%/g, '$1 percent')
      .replace(/\b(\d+)\s*\/\s*100\b/g, '$1 out of 100')
  }
  s = s.replace(/([a-zA-Z0-9])[-_]+([a-zA-Z0-9])/g, '$1 $2')

  // 4. Clean whitespace and split into natural sentence chunks (<=160 chars each)
  const rawSentences = s
    .split(/(?<=[.!?।])\s+|\n+/)
    .map(part => part.replace(/\s+/g, ' ').replace(/^[,;:\s-]+|[,;:\s-]+$/g, '').trim())
    .filter(Boolean)

  const chunks = []
  let total = 0
  for (const sent of rawSentences) {
    if (total >= maxChars) break
    const remaining = maxChars - total
    let piece = sent
    if (piece.length > remaining) {
      // Trim at word boundary, never mid-word
      const cut = piece.slice(0, remaining)
      const lastSpace = cut.lastIndexOf(' ')
      piece = (lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim()
    }
    if (!piece) break
    if (piece.length <= 160) {
      chunks.push(piece)
    } else {
      // Break long sentence at comma or word boundary into <=160 char chunks for reliable Chrome/Android TTS
      let rest = piece
      while (rest.length > 160) {
        const sub = rest.slice(0, 160)
        const brk = Math.max(sub.lastIndexOf(', '), sub.lastIndexOf(' '))
        const head = (brk > 40 ? rest.slice(0, brk) : sub).trim()
        if (head) chunks.push(head)
        rest = rest.slice(head.length).replace(/^[\s,]+/, '').trim()
      }
      if (rest) chunks.push(rest)
    }
    total += piece.length + 1
  }

  const speechText = chunks.join('. ')
  return {
    speechText,
    chunks,
    lang: detectSpeechLang(speechText),
    hasDevanagari: DEVANAGARI_RE.test(speechText),
  }
}

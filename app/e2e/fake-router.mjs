// A stand-in for 9router during the browser tests: an OpenAI-compatible
// /v1/chat/completions that streams a canned answer.
//
// The answer is built from what it was sent, so a test can tell from the screen
// whether the server gave the tutor the clip on screen: with a clip block in the
// system prompt it quotes the line back, without one it says it has none.
// Real models are not called from tests — they cost money and answer differently
// every time.
import { createServer } from 'node:http'

const port = Number(process.env.FAKE_ROUTER_PORT ?? 8199)
let last = null

// The tutor's cloud voice: /v1/audio/speech answers with a tenth of a second
// of silence, and keeps what it was asked to read. A test can make it refuse,
// to see the app fall back to the browser's voice.
let speech = []
let speechFails = false
const silence = (() => {
  const samples = 800
  const wav = Buffer.alloc(44 + samples)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + samples, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(8000, 28)
  wav.writeUInt16LE(1, 32)
  wav.writeUInt16LE(8, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(samples, 40)
  wav.fill(128, 44)
  return wav
})()

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200).end('ok')
    return
  }
  if (req.method === 'GET' && req.url === '/last') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(last))
    return
  }
  if (req.method === 'GET' && req.url === '/speech') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(speech))
    return
  }
  if (req.method === 'POST' && req.url === '/speech/reset') {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      speech = []
      speechFails = raw === 'fail'
      res.writeHead(204).end()
    })
    return
  }
  if (req.method === 'POST' && req.url === '/v1/audio/speech') {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      const body = JSON.parse(raw)
      speech.push({ authorization: req.headers.authorization, ...body })
      if (speechFails) {
        res.writeHead(503).end('overloaded')
        return
      }
      res.writeHead(200, { 'Content-Type': 'audio/wav' }).end(silence)
    })
    return
  }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    res.writeHead(404).end()
    return
  }

  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    last = { headers: { authorization: req.headers.authorization }, body: JSON.parse(raw) }
    const system = last.body.messages[0]?.content ?? ''
    const question = last.body.messages.at(-1)?.content ?? ''
    const line = /Line: "([^"]+)"/.exec(system)?.[1]

    // Asked to draft a dialogue for the console: one, in the JSON asked for,
    // named after the situation it was given.
    const situation = /^Situation: (.*)$/s.exec(question)?.[1]
    // A role-play: its opening, or a correction when the learner's line has
    // the mistake it knows, and a reply that quotes them. Feedback quotes it too.
    const roleplay = system.startsWith('You are the role-play partner')
      ? JSON.stringify(
          question.startsWith('(The scene starts')
            ? { better: '', why: '', reply: /You play (.+?)\./.exec(system)?.[1] === 'Barista' ? 'Hi there! What can I get for you?' : 'Thanks for coming in. Could you tell me about yourself?' }
            : /since two years/.test(question)
              ? { better: 'I have worked in marketing for two years.', why: 'Dùng hiện tại hoàn thành với "for", không dùng "since two years".', reply: 'Great. Why do you want this job?' }
              : { better: '', why: '', reply: `You said: ${question} Tell me more?` },
        )
      : system.startsWith('You are an experienced TOEIC')
        ? JSON.stringify({
            // Two points for every question it was sent.
            answers: [...question.matchAll(/^Question (\d+) \(out of/gm)].map((m) => ({
              number: Number(m[1]),
              score: 2,
              comment: `Câu ${m[1]}: đúng ý nhưng còn ngắn.`,
              corrections: [],
              better: 'A longer answer.',
            })),
            level: 'B1',
            summary: 'Bạn làm trọn đề và đúng trọng tâm.',
            strengths: ['Trả lời đủ các câu'],
            tips: ['Thêm ví dụ cụ thể.'],
          })
      : system.startsWith('You are an English speaking coach')
        ? JSON.stringify({
            summary: 'Bạn trả lời tự tin và rõ ràng.',
            strengths: ['Câu ngắn, dễ hiểu'],
            fixes: [{ said: 'I work in marketing since two years', better: 'I have worked in marketing for two years.', why: 'Hiện tại hoàn thành với "for".' }],
            phrases: [{ phrase: "I'm keen to learn more about…", note: 'Thể hiện mong muốn một cách tích cực.' }],
          })
        : system.startsWith('You are an experienced English writing teacher')
          ? JSON.stringify({
              scores: { task: 4, grammar: 3, vocabulary: 3, organisation: 4 },
              level: 'B1',
              summary: 'Email rõ ràng và đủ ý.',
              strengths: ['Chào hỏi lịch sự'],
              corrections: /I can comes/.test(question)
                ? [{ original: 'I can comes on Friday.', corrected: 'I can come to the lunch on Friday.', why: 'Sau "can" dùng động từ nguyên mẫu.', vi: 'Tôi có thể đến bữa trưa vào thứ Sáu.' }]
                : [],
              improved: 'Hi Minh,\n\nThank you for organising the lunch. I would love to come on Friday.\n\nBest,\nLan',
              tips: ['Dùng "Would it be possible to…" để hỏi lịch sự.'],
            })
          : system.startsWith('You are an experienced English speaking teacher')
            ? JSON.stringify({
                scores: { task: 4, grammar: 2, vocabulary: 3, organisation: 3 },
                level: 'A2',
                summary: 'Bạn tả đúng ảnh nhưng còn ngắn.',
                strengths: ['Nói đúng nội dung chính'],
                corrections: [{ original: 'I see a man sell many fruit.', corrected: 'I see a man selling a lot of fruit.', why: 'Sau "see + người" dùng V-ing.', vi: 'Tôi thấy một người đàn ông đang bán nhiều trái cây.' }],
                improved: 'This photo shows an outdoor fruit stall. A man is arranging the fruit.',
                tips: ['Nói thêm về hậu cảnh.'],
              })
            : null
    // The blog's writer agent: an article that passes every rule, in each
    // language, and a review that passes it.
    const writing = system.startsWith('You write articles for the Shadowline English blog')
      ? writerArticle('vi', /^Topic: (.*)$/m.exec(question)?.[1] ?? 'Bài viết')
      : system.startsWith('You adapt articles from the Shadowline English blog')
        ? writerArticle('en', 'Since vs for: when to use which')
        : system.startsWith('You review an article for the Shadowline English blog')
          ? JSON.stringify({ pass: true, issues: [] })
          : null
    const answer = writing
      ? writing
      : roleplay
      ? roleplay
      : system.startsWith('You write short, natural everyday English dialogues') && situation
      ? JSON.stringify({
          title: `Drafted: ${situation}`,
          situation: 'Bạn mua thuốc ở hiệu thuốc.',
          topic: 'Health',
          lines: [
            { speaker: 'A', name: 'Pharmacist', text: 'Hi, how can I help you today?', vi: 'Chào bạn, tôi giúp gì được?' },
            { speaker: 'B', name: 'You', text: 'Do you have something for a headache?', vi: 'Bạn có thuốc đau đầu không?' },
            { speaker: 'A', name: 'Pharmacist', text: 'Sure. Take one of these every six hours.', vi: 'Có. Cứ sáu tiếng uống một viên.' },
          ],
          phrases: [{ phrase: 'Do you have something for …?', note: 'Hỏi mua thuốc cho một triệu chứng.' }],
        })
      : line
        ? `You asked: ${question}\n\nThe line is **${line}**. Stress the *second* word.`
        : `You asked: ${question}\n\nNo clip is open, so here is a general tip:\n- keep the **final** sounds`

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
    // A few pieces, a little apart, so the stream is a stream.
    const pieces = answer.match(writing ? /.{1,400}/gs : /.{1,12}/gs) ?? [answer]
    let i = 0
    const next = () => {
      if (i === pieces.length) {
        res.end('data: [DONE]\n\n')
        return
      }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pieces[i++] } }] })}\n\n`)
      setTimeout(next, 15)
    }
    next()
  })
}).listen(port)

/** An article as the writer agent asks for it, long and shaped enough to
 *  pass its rules. */
function writerArticle(lang, title) {
  const para =
    lang === 'vi'
      ? 'Đây là phần giải thích rõ ràng, có ví dụ, giúp người học Việt Nam hiểu khi nào dùng từ này cho đúng trong lúc nói hằng ngày.'
      : 'This part explains clearly, with examples, how learners can choose the right word when they speak English every day.'
  const body = [1, 2, 3, 4]
    .map((n) => `## ${lang === 'vi' ? 'Phần' : 'Part'} ${n}\n\n${Array(7).fill(para).join(' ')}\n\n\`I have lived here since 2020.\` /sɪns/\n`)
    .join('\n')
  return JSON.stringify({
    title,
    slug: '',
    description:
      lang === 'vi'
        ? 'Hướng dẫn dễ hiểu kèm ví dụ, lỗi hay gặp và bài tập nhỏ để bạn dùng đúng ngay hôm nay khi nói tiếng Anh.'
        : 'A clear guide with examples, common mistakes and a short exercise, so you use it right when you speak English today.',
    keyword: lang === 'vi' ? 'since và for' : 'since vs for',
    topic: lang === 'vi' ? 'Ngữ pháp' : 'Grammar',
    body_md: body,
    faq: [
      { q: lang === 'vi' ? 'Có dùng since với quá khứ đơn không?' : 'Can since go with the past simple?', a: lang === 'vi' ? 'Thường là không.' : 'Usually not.' },
      { q: lang === 'vi' ? 'For có đứng đầu câu được không?' : 'Can for start a sentence?', a: lang === 'vi' ? 'Có, nhưng ít gặp.' : 'Yes, but rarely.' },
    ],
  })
}

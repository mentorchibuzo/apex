'use client';

import { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { playClick, playCorrect, playWrong } from '@/lib/sound';
import { haptic } from '@/lib/haptics';
import { getUser, getToken } from '@/lib/auth';
import { getCachedQuestions, cacheQuestions } from '@/lib/questionCache';
import { trackQuizEvent } from '@/components/AnalyticsTracker';
import { trackEvent } from '@/lib/tracking';
import { trackAnswerSubmitted, trackSessionTerminated, trackExplanationViewed, trackTextCopied } from '@/lib/telemetry';
import { gradeAnswer, typeOf, canSubmitAnswer } from '@/lib/quiz-types';
import { sectionsForTopic, TOPIC_PASS_PCT, TOPIC_QUIZ_LENGTH, TOPIC_MIN_QUESTIONS, EXPLAIN_MIN_WORDS, countWords } from '@/lib/topic-match';
import RichTextEditor from '@/components/RichTextEditor';
import BtnSpinner from '@/components/BtnSpinner';
import QuestionRenderer from '@/components/exam/QuestionRenderer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import CodeBlock from '@/components/CodeBlock';
import StreakModal from '@/components/StreakModal';
import { ChevronLeft, Clock, Check, AlertTriangle, Flame } from 'lucide-react';

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getCorrectKeys(correctAnswer) {
  if (Array.isArray(correctAnswer)) return correctAnswer.map(v => String(v).toLowerCase());
  if (correctAnswer == null) return [];
  return [String(correctAnswer).toLowerCase()];
}

function isAnswerCorrect(selectedKey, correctAnswer) {
  if (selectedKey == null || correctAnswer == null) return false;
  if (Array.isArray(selectedKey)) {
    if (!Array.isArray(correctAnswer)) return false;
    const a = selectedKey.map(v => String(v).toLowerCase()).sort().join('|');
    const b = correctAnswer.map(v => String(v).toLowerCase()).sort().join('|');
    return a === b;
  }
  return getCorrectKeys(correctAnswer).includes(String(selectedKey).toLowerCase());
}

const SEEN_KEY_PREFIX = 'apex_seen_'

const FUNNY_COMMENTS = {
  high: [
    "Department don officially fear me. 😎📚",
    "The examiner go think say I set the questions. 😂🔥",
    "Brain.exe running at 100%. 🚀🧠",
    "No be pride... na evidence. 😌🏆",
    "If this exam na football, na hat-trick be this. ⚽🔥",
    "ChatGPT fit rest today. 😂💯",
    "My village people missed today's meeting. 😂",
    "I no read finish... I conquered finish. 😤🔥",
    "The questions were asking me for answers. 😭😂",
    "Legend status unlocked. 🏅"
  ],
  good: [
    "We're cooking... just not Michelin star yet. 🍳😂",
    "Steady progress. GPA dey smile already. 📈",
    "Almost embarrassed the examiner. 😂",
    "One more attempt and it's over for this course. 😤",
    "Confidence: 📈 Marks: 📈 Happiness: 📈",
    "I came. I saw. I nearly conquered. 😂",
    "Na small remain make I become lecturer. 😭",
    "My calculator even proud of me. 😂",
    "No panic. Semester still dey. 💪",
    "The comeback has started. 🚀"
  ],
  mid: [
    "I understand the assignment... small. 😂",
    "The exam understood me more than I understood it. 😭",
    "Loading... intelligence 67%. ⏳😂",
    "We're making progress. Slowly but surely. 📚",
    "This one na warm-up. 😤",
    "At least I no submit blank. 😭",
    "The examiner won this round. 🤝😂",
    "Brain buffering... please wait. 🧠⏳",
    "Hope is still alive. 😂",
    "Revision and I need to become friends. 📖"
  ],
  low: [
    "The questions and I met for the first time today. 😭",
    "Even Google would need time for this one. 😂",
    "Respectfully... what was that? 💀",
    "The exam cooked me medium rare. 🔥😭",
    "Character development activated. 📚😂",
    "At least I now know what NOT to read. 😭",
    "This score is between me and God. 😂",
    "The examiner definitely knows me personally. 😭",
    "Mission failed... semester continues. 💪",
    "Round 2 loading... this time with vengeance. 😤"
  ]
}

function getFunnyComment(pct) {
  const list = pct >= 80 ? FUNNY_COMMENTS.high : pct >= 60 ? FUNNY_COMMENTS.good : pct >= 40 ? FUNNY_COMMENTS.mid : FUNNY_COMMENTS.low
  return list[Math.floor(Math.random() * list.length)]
}

function getSeenIds(code) {
  try {
    const raw = localStorage.getItem(SEEN_KEY_PREFIX + code.toUpperCase().replace(/\s+/g, ''))
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

function markSeenIds(code, ids) {
  try {
    const key = SEEN_KEY_PREFIX + code.toUpperCase().replace(/\s+/g, '')
    const existing = getSeenIds(code)
    const updated = [...new Set([...existing, ...ids])]
    localStorage.setItem(key, JSON.stringify(updated))
  } catch {}
}

function clearSeenIds(code) {
  try {
    localStorage.removeItem(SEEN_KEY_PREFIX + code.toUpperCase().replace(/\s+/g, ''))
  } catch {}
}

export default function QuizPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
        <p className="text-sm text-muted-foreground">Loading questions…</p>
      </div>
    }>
      <QuizInner />
    </Suspense>
  );
}

function QuizInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = params.code?.toUpperCase() || '';

  // ── Topic-check mode (?topic=<id>&title=<t>&autocheck=1) ──
  // Same quiz machine, scoped to one plan topic: the pool is drawn from
  // question sections matching the topic title, and scoring TOPIC_PASS_PCT%+
  // auto-checks the topic off. Fewer than TOPIC_MIN_QUESTIONS matched =
  // "no quiz available" (caller ticks directly instead).
  const topicId = searchParams.get('topic') || '';
  const topicTitle = searchParams.get('title') || '';
  const autocheck = searchParams.get('autocheck') === '1';
  const topicMode = !!topicId;

  const [allQuestions, setAllQuestions] = useState([]);
  const [sections, setSections] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quizStarted, setQuizStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [finished, setFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(30);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [playerSchool, setPlayerSchool] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [streakInfo, setStreakInfo] = useState(null);
  const [showStreakModal, setShowStreakModal] = useState(false);
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [restoredProgress, setRestoredProgress] = useState(null);
  const [settings, setSettings] = useState({ questionLimit: 10, timePerQuestion: 30, offline: false, year: 'mix', mode: 'normal', negMark: false });
  const [showMore, setShowMore] = useState(false);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const isDrill = settings.mode === 'drill';
  const [cheatWarning, setCheatWarning] = useState('')
  const [shareCardUrl, setShareCardUrl] = useState('')
  const [showShareOptions, setShowShareOptions] = useState(false)
  const [revealAnswer, setRevealAnswer] = useState(false)
  const shareCommentRef = useRef('')
  const startTime = useRef(Date.now());
  const timerRef = useRef(null);

  const PROGRESS_KEY = `quiz_progress_${code.toLowerCase()}`;
  const postedTopicDone = useRef(false);

  // Topic pool: questions from bank sections matching the topic title.
  const topicPool = useMemo(() => {
    if (!topicMode || !sections.length) return [];
    const matched = new Set(sectionsForTopic(sections.map(s => s.section_title), topicTitle));
    if (!matched.size) return [];
    return sections.filter(s => matched.has(s.section_title)).flatMap(s => s.questions);
  }, [topicMode, sections, topicTitle]);
  const topicEmpty = topicMode && !loading && topicPool.length < TOPIC_MIN_QUESTIONS;
  const stateRef = useRef({});
  const selectedIndicesRef = useRef([]);
  const unmountSaved = useRef(false);
  const prevAnswerCount = useRef(0);

  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY)
      return raw ? JSON.parse(raw) : null
    } catch { return null }
  }

  function clearProgress() {
    try { localStorage.removeItem(PROGRESS_KEY) } catch {}
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      const cached = await getCachedQuestions(code)
      if (cancelled) return
      if (cached && cached.length > 0) {
        setAllQuestions(cached)
        setLoading(false)
        const saved = loadProgress()
        if (saved && saved.currentIndex < saved.questionCount) {
          if (saved.settings) setSettings(saved.settings)
          setRestoredProgress(saved)
          setShowResumePrompt(true)
        } else {
          startTime.current = Date.now()
        }
      }
      if (settings.offline && cached?.length > 0) return
      try {
        const res = await fetch(`/api/questions?course=${encodeURIComponent(code)}`)
        const data = await res.json()
        if (cancelled) return
      let allQ = []
      if (data.sections) allQ = data.sections.flatMap((s) => s.questions)
      else if (Array.isArray(data)) allQ = data
      setSections(Array.isArray(data.sections) ? data.sections : [])
      setAllQuestions(allQ)
        cacheQuestions(code, allQ)
        if (!cached || cached.length === 0) {
          const saved = loadProgress()
          if (saved && saved.currentIndex < saved.questionCount) {
            if (saved.settings) setSettings(saved.settings)
            setRestoredProgress(saved)
            setShowResumePrompt(true)
          } else {
            startTime.current = Date.now()
          }
        }
      } catch { /* offline - cached data already loaded */ }
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [code, settings.offline])

  // Topic-check start: short sharp quiz from the matched pool only.
  function handleStartTopicQuiz() {
    const pool = shuffleArray(topicPool).slice(0, Math.min(TOPIC_QUIZ_LENGTH, topicPool.length))
    if (!pool.length) return
    playClick()
    selectedIndicesRef.current = pool.map(q => allQuestions.indexOf(q))
    setQuestions(pool)
    setSettings(s => ({ ...s, questionLimit: pool.length, mode: 'normal', negMark: false }))
    setQuizStarted(true)
    setTimeLeft(settings.timePerQuestion)
    setStreak(0)
    setBestStreak(0)
    setCurrentIndex(0)
    setSelected(null)
    setAnswers([])
    startTime.current = Date.now()
    trackQuizEvent('quiz_started', { course: code, topic: topicId, questionCount: pool.length, mode: 'topic-check' })
  }

  // Auto check-off: pass the topic quiz and the topic ticks itself.
  useEffect(() => {
    if (!finished || !topicMode || !autocheck) return
    if (pct < TOPIC_PASS_PCT || postedTopicDone.current) return
    postedTopicDone.current = true
    try {
      const u = getUser()
      if (!u?.email) return
      fetch('/api/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: u.email, topicId, itemId: 'manual', kind: 'topic', via: 'quiz' }),
      }).catch(() => {})
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished])

  // ── No-quiz topics default to prove-by-writing (same 200+ word bar as
  // the tick modal, same standardized editor). No free ticks anywhere.
  function TopicExplain({ topicId, topicTitle, slug }) {
    const [noteHtml, setNoteHtml] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const words = countWords(noteHtml)
    const ready = words >= EXPLAIN_MIN_WORDS
    async function submit() {
      if (saving || !ready) return
      const u = getUser()
      if (!u?.email) { setError('Sign in to save your explanation.'); return }
      setSaving(true)
      setError('')
      try {
        const res = await fetch('/api/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: u.email, topicId, itemId: 'manual', kind: 'topic', via: 'note', note: noteHtml }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not save')
        haptic.success()
        router.push(`/${slug}/${encodeURIComponent(topicId)}`)
      } catch (e) {
        setError(e?.message || 'Could not save — try again.')
      } finally {
        setSaving(false)
      }
    }
    return (
      <div className="space-y-3">
        <div className="max-h-64 overflow-y-auto text-left">
          <RichTextEditor value={noteHtml} onChange={setNoteHtml} placeholder="Explain what you learned in your own words…" tall />
        </div>
        <div className="flex items-center justify-between px-1">
          <span className={'text-xs font-bold ' + (ready ? 'text-green-500' : 'text-muted-foreground')}>
            {words}/{EXPLAIN_MIN_WORDS} words
          </span>
          {!!error && <span className="text-xs font-semibold text-red-500">{error}</span>}
        </div>
        <Button className="w-full py-5 text-sm font-bold" disabled={saving || !ready} onClick={submit}>
          {saving ? <span className="flex items-center justify-center gap-2"><BtnSpinner /> Saving…</span> : 'Submit & check off'}
        </Button>
      </div>
    )
  }

  function handleResume(saved) {
    if (saved.settings) setSettings(saved.settings);
    const indices = saved.selectedIndices || [];
    if (indices.length > 0) {
      selectedIndicesRef.current = indices;
      setQuestions(indices.map(i => allQuestions[i]).filter(Boolean));
    } else {
      setQuestions(allQuestions);
    }
    setQuizStarted(true);
    setCurrentIndex(saved.currentIndex);
    setAnswers(saved.answers);
    setTimeLeft(Math.max(1, saved.timeLeft || saved.settings?.timePerQuestion || 30));
    setPlayerName(saved.playerName || '');
    setPlayerSchool(saved.playerSchool || '');
    startTime.current = Date.now() - (saved.timeElapsed || 0);
    setShowResumePrompt(false);
    setRestoredProgress(null);
  }

  function handleStartFresh() {
    clearProgress();
    startTime.current = Date.now();
    setShowResumePrompt(false);
    setRestoredProgress(null);
    setRevealAnswer(false);
  }

  function handleStartQuiz() {
    setRevealAnswer(false);
    let available = allQuestions;
    if (settings.year && settings.year !== 'mix') {
      available = allQuestions.filter(q => q.year && String(q.year) === settings.year);
    }
    const seen = getSeenIds(code);
    let unseen = available.filter((q, idx) => !seen.includes(idx));
    if (unseen.length === 0) {
      clearSeenIds(code);
      unseen = available;
    }
    const limit = settings.questionLimit;
    if (limit > 0 && limit < unseen.length) {
      const selected = shuffleArray(unseen).slice(0, limit);
      selectedIndicesRef.current = selected.map(q => allQuestions.indexOf(q));
      setQuestions(selected);
    } else {
      selectedIndicesRef.current = unseen.map(q => allQuestions.indexOf(q));
      setQuestions(shuffleArray(unseen));
    }
    setQuizStarted(true);
    const t = settings.mode === 'drill' ? 10 : settings.timePerQuestion;
    if (settings.mode === 'drill') setSettings(s => ({ ...s, timePerQuestion: 10 }));
    setTimeLeft(t);
    setStreak(0);
    setBestStreak(0);
    startTime.current = Date.now();
    trackQuizEvent('quiz_started', { course: code, questionCount: settings.questionLimit, timePerQuestion: t, mode: settings.mode });
  }

  useEffect(() => {
    if (loading || !quizStarted || finished) return;
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) { clearInterval(timerRef.current); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [loading, quizStarted, finished, currentIndex]);

  useEffect(() => {
    if (timeLeft === 0 && !finished && quizStarted && !revealAnswer) {
      handleNext(true);
    }
  }, [timeLeft]);

  useEffect(() => {
    stateRef.current = { currentIndex, answers, timeLeft, playerName, playerSchool, finished, questionCount: questions.length, settings };
  });

  useEffect(() => {
    if (!finished) return
    const generateCard = async () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 600
        canvas.height = 500
        const ctx = canvas.getContext('2d')

        const grad = ctx.createLinearGradient(0, 0, 0, 500)
        grad.addColorStop(0, '#130f40')
        grad.addColorStop(1, '#2c2c54')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, 600, 500)

        ctx.fillStyle = '#ff9f43'
        ctx.fillRect(0, 0, 600, 8)

        const comment = getFunnyComment(pct)
        shareCommentRef.current = comment
        ctx.font = 'bold 24px sans-serif'
        ctx.fillStyle = '#ff9f43'
        ctx.textAlign = 'center'
        ctx.fillText(comment, 300, 120)

        ctx.font = 'bold 28px sans-serif'
        ctx.fillStyle = '#ffffff'
        ctx.fillText('APEX', 300, 200)
        ctx.font = '13px sans-serif'
        ctx.fillStyle = 'rgba(255,255,255,0.5)'
        ctx.fillText('quiz.apex.app', 300, 218)

        const cardY = 255, cardH = 170
        ctx.beginPath()
        const cr = 20
        ctx.moveTo(40 + cr, cardY)
        ctx.lineTo(40 + 520 - cr, cardY)
        ctx.quadraticCurveTo(40 + 520, cardY, 40 + 520, cardY + cr)
        ctx.lineTo(40 + 520, cardY + cardH - cr)
        ctx.quadraticCurveTo(40 + 520, cardY + cardH, 40 + 520 - cr, cardY + cardH)
        ctx.lineTo(40 + cr, cardY + cardH)
        ctx.quadraticCurveTo(40, cardY + cardH, 40, cardY + cardH - cr)
        ctx.lineTo(40, cardY + cr)
        ctx.quadraticCurveTo(40, cardY, 40 + cr, cardY)
        ctx.closePath()
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        ctx.fill()

        ctx.textAlign = 'center'
        ctx.font = 'bold 64px sans-serif'
        ctx.fillStyle = '#ff9f43'
        ctx.fillText(`${correctCount}/${total}`, 300, cardY + 90)

        ctx.font = '18px sans-serif'
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        ctx.fillText(`${pct}% · ${formatTime(elapsedSeconds)} · ${code}`, 300, cardY + 135)

        ctx.font = '12px sans-serif'
        ctx.fillStyle = 'rgba(255,255,255,0.3)'
        ctx.textAlign = 'center'
        ctx.fillText('Download Apex 👉 quiz.apex.app', 300, 470)
        ctx.textAlign = 'left'

        setShareCardUrl(canvas.toDataURL('image/png'))
      } catch {}
    }
    generateCard()
  }, [finished])

  useEffect(() => {
    if (topicMode) return; // topic checks must not clobber course progress
    if (quizStarted && !finished && answers.length > 0 && answers.length !== prevAnswerCount.current) {
      prevAnswerCount.current = answers.length;
      const data = {
        currentIndex,
        answers,
        timeLeft,
        playerName,
        playerSchool,
        questionCount: questions.length,
        selectedIndices: selectedIndicesRef.current,
        timeElapsed: Date.now() - startTime.current,
        settings,
        savedAt: Date.now(),
      }
      try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(data)) } catch {}
    }
  }, [answers, quizStarted, finished]);

  useEffect(() => {
    unmountSaved.current = false;
    if (topicMode) return; // topic checks must not clobber course progress
    return () => {
      if (!unmountSaved.current) {
        unmountSaved.current = true;
        const s = stateRef.current;
        if (!s.finished && s.answers?.length > 0) {
          const cfg = s.settings ?? {};
      const data = {
            currentIndex: s.currentIndex ?? 0,
            answers: s.answers ?? [],
            timeLeft: s.timeLeft ?? (cfg.timePerQuestion || 30),
            playerName: s.playerName ?? '',
            playerSchool: s.playerSchool ?? '',
            questionCount: s.questionCount ?? 0,
            selectedIndices: selectedIndicesRef.current,
            timeElapsed: Date.now() - startTime.current,
            settings: cfg,
            savedAt: Date.now(),
          }
          try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(data)) } catch {}
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!quizStarted || finished) return
    const block = (e) => { e.preventDefault(); return false }
    document.addEventListener('contextmenu', block)
    return () => {
      document.removeEventListener('contextmenu', block)
    }
  }, [quizStarted, finished])

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
        <Card className="w-full max-w-lg flex items-center justify-center py-20">
          <p className="text-sm text-muted-foreground">Loading questions...</p>
        </Card>
      </div>
    );
  }

  if (allQuestions.length === 0) {
    // Topic mode with an empty bank = "no quiz available": default to
    // prove-by-writing so the flow never dead-ends.
    if (topicMode) {
      const slug = String(code).toLowerCase().replace(/\s+/g, '');
      return (
        <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
          <Card className="w-full max-w-lg space-y-4 py-10 text-center">
            <div className="text-5xl">📝</div>
            <h2 className="px-6 text-lg font-extrabold">{topicTitle || 'This topic'}</h2>
            <p className="px-6 text-sm text-muted-foreground">No questions for this course yet — explain what you learned instead ({EXPLAIN_MIN_WORDS}+ words).</p>
            <div className="space-y-2 px-6 pt-2">
              <TopicExplain topicId={topicId} topicTitle={topicTitle} slug={slug} />
              <Link href={`/${slug}/${encodeURIComponent(topicId)}`} className="block">
                <Button variant="ghost" className="w-full">Back to topic</Button>
              </Link>
            </div>
          </Card>
        </div>
      );
    }
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
        <Card className="w-full max-w-lg flex items-center justify-center py-20 text-center">
          <div>
            <div className="mb-4 text-5xl">📚</div>
            <p className="text-muted-foreground">No questions for {code}</p>
            <Link href="/courses" className="mt-5 inline-block">
              <Button className="mt-5 px-6">Back to Courses</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  // ─────────── RESUME PROMPT (course mode only — topic checks never
  // touch saved course progress) ───────────
  if (showResumePrompt && restoredProgress && !topicMode) {
    const answered = restoredProgress.answers.length;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
        <Card className="w-full max-w-lg flex items-center justify-center py-16 px-8 text-center">
          <div className="space-y-4">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10">
              <span className="text-3xl">▶️</span>
            </div>
            <h2 className="text-xl font-bold">Resume Quiz?</h2>
            <p className="text-sm text-muted-foreground">
              You've answered {answered} question{answered !== 1 ? 's' : ''} so far.
            </p>
            <div className="flex gap-3 pt-2">
              <Button onClick={() => handleResume(restoredProgress)} className="flex-1 py-5 text-base font-semibold">
                Resume
              </Button>
              <Button variant="outline" onClick={handleStartFresh} className="flex-1 py-5 text-base font-semibold">
                Start Fresh
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // ─────────── SETTINGS SCREEN ───────────
  if (!quizStarted) {
    // Topic-check mode: short scoped quiz instead of full setup.
    if (topicMode) {
      const slug = String(code).toLowerCase().replace(/\s+/g, '');
      if (topicEmpty) {
        return (
          <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
            <Card className="w-full max-w-lg space-y-4 py-10 text-center">
              <div className="text-5xl">📝</div>
              <h2 className="px-6 text-lg font-extrabold">{topicTitle || 'This topic'}</h2>
              <p className="px-6 text-sm text-muted-foreground">No quiz questions for this topic yet — explain what you learned instead ({EXPLAIN_MIN_WORDS}+ words).</p>
              <div className="space-y-2 px-6 pt-2">
                <TopicExplain topicId={topicId} topicTitle={topicTitle} slug={slug} />
                <Link href={`/${slug}/${encodeURIComponent(topicId)}`} className="block">
                  <Button variant="ghost" className="w-full">Back to topic</Button>
                </Link>
              </div>
            </Card>
          </div>
        );
      }
      return (
        <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-24">
          <Card className="w-full max-w-lg space-y-4 py-10 text-center">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10">
              <span className="text-3xl">✅</span>
            </div>
            <h2 className="px-6 text-lg font-extrabold">{topicTitle || 'Topic check'}</h2>
            <p className="px-6 text-sm text-muted-foreground">
              {Math.min(TOPIC_QUIZ_LENGTH, topicPool.length)} quick questions · score {TOPIC_PASS_PCT}%+ to check this topic off.
            </p>
            <div className="space-y-2 px-6 pt-2">
              <Button className="w-full py-5 text-base font-bold" onClick={handleStartTopicQuiz}>
                Start topic quiz
              </Button>
              <Link href={`/${slug}/${encodeURIComponent(topicId)}`} className="block">
                <Button variant="ghost" className="w-full">Study first</Button>
              </Link>
            </div>
          </Card>
        </div>
      );
    }
    const limitOptions = [5, 10, 15, 20, 25, 30, 50, allQuestions.length];
    const timeOptions = [5, 10, 15, 20, 30, 45, 60, 90, 120];
    return (
      <div className="flex min-h-dvh flex-col bg-background px-5 pb-24 pt-6">
        <div className="mx-auto w-full max-w-lg">
          {/* Top bar */}
          <div className="mb-5 flex items-center justify-between">
            <Link href={`/courses/${code.toLowerCase()}`} className="flex size-10 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/80">
              <ChevronLeft className="size-4" />
            </Link>
            <h1 className="text-lg font-bold">Quiz</h1>
            <div className="size-10" />
          </div>

          <div className="space-y-4">
          <div className="space-y-3">
            <label className="text-sm font-semibold">Number of Questions</label>
            <div className="flex flex-wrap gap-2">
              {limitOptions.map((n) => (
                <Button
                  key={n}
                  variant={settings.questionLimit === n ? 'default' : 'outline'}
                  className="min-w-[60px] flex-1 text-sm"
                  onClick={() => setSettings(s => ({ ...s, questionLimit: n }))}
                >
                  {n === allQuestions.length ? 'All' : n}
                </Button>
              ))}
            </div>
          </div>

          {allQuestions.length > 0 && (
            <p className="text-center text-xs text-muted-foreground">
              {settings.questionLimit >= allQuestions.length
                ? `All ${allQuestions.length} questions`
                : `${settings.questionLimit} of ${allQuestions.length}`}
              {settings.mode === 'drill' ? ' · ⚡ drill · 10s each' : ` · ${settings.timePerQuestion}s each`}
              {settings.negMark ? ' · −1 marking' : ''}
            </p>
          )}

          <button onClick={() => setShowMore(v => !v)} className="w-full rounded-xl border py-2 text-xs font-bold text-muted-foreground hover:bg-muted/60">
            {showMore ? 'Hide setup options ↑' : '⚙ Setup options (mode, timer, marking…)'}
          </button>

          {showMore && (<>
          <div className="space-y-3">
            <label className="text-sm font-semibold">Mode</label>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={settings.mode !== 'drill' ? 'default' : 'outline'}
                className="flex-1 text-sm"
                onClick={() => setSettings(s => ({ ...s, mode: 'normal' }))}
              >
                Normal
              </Button>
              <Button
                variant={settings.mode === 'drill' ? 'default' : 'outline'}
                className="flex-1 text-sm"
                onClick={() => setSettings(s => ({ ...s, mode: 'drill', timePerQuestion: 10 }))}
              >
                ⚡ Speed drill
              </Button>
            </div>
            {settings.mode === 'drill' && (
              <p className="text-xs text-muted-foreground">10s per question · one tap answers instantly · streaks earn glory.</p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border p-4">
            <div>
              <div className="text-sm font-semibold">Negative marking</div>
              <div className="text-xs text-muted-foreground">−1 for every wrong answer, like school exams</div>
            </div>
            <button
              onClick={() => setSettings(s => ({ ...s, negMark: !s.negMark }))}
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors"
              style={{ backgroundColor: settings.negMark ? 'var(--color-primary)' : '#ccc' }}
            >
              <span
                className="pointer-events-none inline-block size-5 rounded-full bg-white shadow-lg transition-transform"
                style={{ transform: settings.negMark ? 'translateX(20px)' : 'translateX(0)' }}
              />
            </button>
          </div>

          <div className="space-y-3">
            <label className="text-sm font-semibold">Time per Question</label>
            <div className="flex flex-wrap gap-2">
              {timeOptions.map((t) => (
                <Button
                  key={t}
                  variant={settings.timePerQuestion === t ? 'default' : 'outline'}
                  className="min-w-[60px] flex-1 text-sm"
                  onClick={() => setSettings(s => ({ ...s, timePerQuestion: t }))}
                >
                  {t}s
                </Button>
              ))}
            </div>
          </div>

            <div className="flex items-center justify-between rounded-xl border p-4">
              <div>
                <div className="text-sm font-semibold">Offline Mode</div>
                <div className="text-xs text-muted-foreground">Use cached questions (no internet)</div>
              </div>
              <button
                onClick={() => setSettings(s => ({ ...s, offline: !s.offline }))}
                className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors"
                style={{ backgroundColor: settings.offline ? 'var(--color-primary)' : '#ccc' }}
              >
                <span
                  className="pointer-events-none inline-block size-5 rounded-full bg-white shadow-lg transition-transform"
                  style={{ transform: settings.offline ? 'translateX(20px)' : 'translateX(0)' }}
                />
              </button>
            </div>

            {(() => {
              const yearSet = [...new Set(allQuestions.map(q => q.year).filter(Boolean))].sort();
              if (yearSet.length <= 1) return null;
              return (
                <div className="space-y-3">
                  <label className="text-sm font-semibold">Question Year</label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant={settings.year === 'mix' ? 'default' : 'outline'}
                      className="min-w-[60px] flex-1 text-sm"
                      onClick={() => setSettings(s => ({ ...s, year: 'mix' }))}
                    >
                      Mix
                    </Button>
                    {yearSet.map((y) => (
                      <Button
                        key={y}
                        variant={settings.year === String(y) ? 'default' : 'outline'}
                        className="min-w-[60px] flex-1 text-sm"
                        onClick={() => setSettings(s => ({ ...s, year: String(y) }))}
                      >
                        {y}
                      </Button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </>)}

            <Button onClick={handleStartQuiz} className="w-full py-6 text-base font-bold tracking-wide">
              START QUIZ
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const total = questions.length;
  const question = questions[currentIndex];
  const optionKeys = Object.keys(question?.options || {});
  const correctKeys = getCorrectKeys(question?.correct_answer);
  const totalAnswered = answers.length;
  const correctCount = answers.reduce((count, a) => {
    const q = questions[a.questionIndex];
    return count + (gradeAnswer(q || {}, a.selected) === true ? 1 : 0);
  }, 0);
  // Negative marking (school style): −1 per answered-but-wrong, blanks score 0.
  const wrongCount = answers.reduce((count, a) => {
    const q = questions[a.questionIndex];
    const blank = a.selected == null || a.selected === '' || (typeof a.selected === 'object' && Object.keys(a.selected).length === 0);
    return count + (!blank && gradeAnswer(q || {}, a.selected) === false ? 1 : 0);
  }, 0);
  // Written/clinical formats (essay, MEQ, viva, OSCE) are self-reviewed, not auto-scored.
  const ungradedCount = answers.reduce((count, a) => {
    const q = questions[a.questionIndex];
    return count + (gradeAnswer(q || {}, a.selected) == null ? 1 : 0);
  }, 0);
  const gradedTotal = total - ungradedCount;
  const adjustedScore = settings.negMark ? Math.max(0, correctCount - wrongCount) : correctCount;
  const adjustedPct = total > 0 ? Math.round((adjustedScore / total) * 100) : 0;
  const qType = typeOf(question);
  const canSubmit = canSubmitAnswer(question || {}, selected);
  const elapsedSeconds = Math.floor((Date.now() - startTime.current) / 1000);
  const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  // Speed drill: a single option tap answers and moves on instantly.
  const DRILL_INSTANT = ['sba', 'tf', 'image', 'assertion'];
  function handleQuickPick(key) {
    if (revealAnswer || !isDrill || !DRILL_INSTANT.includes(qType)) return;
    playClick();
    setSelected(key);
    trackQuizEvent('quiz_answer', { course: code, question: currentIndex, selected: key, mode: 'drill' });
    setTimeout(() => handleNext(false, key), 80);
  }

  function handleShowAnswer() {
    clearInterval(timerRef.current);
    setRevealAnswer(true);
    if (question?.explanation) {
      trackExplanationViewed({ question_id: question._id || question.id || `${question.question?.slice(0, 30)}`, duration_ms: 0 });
    }
  }

  function correctValueFor(q) {
    const t = typeOf(q || {});
    if (t === 'fib') return (q?.blankAnswers || [''])[0];
    if (t === 'match') {
      const out = {};
      (q?.pairs || []).forEach((p, i) => { out[i] = p.answer; });
      return out;
    }
    if (t === 'mtf') return { ...(q?.correct_answer || {}) };
    return q?.correct_answer;
  }

  function handleNextAfterReveal() {
    setRevealAnswer(false);
    const newAnswers = [...answers, { selected: correctValueFor(question) ?? selected, questionIndex: currentIndex, question: question.question, options: question.options, type: qType, correctKey: question?.correct_answer ?? question?.blankAnswers ?? null }];
    setAnswers(newAnswers);
    const finalCorrectCount = newAnswers.reduce((count, a) => {
      const q = questions[a.questionIndex];
      return count + (gradeAnswer(q || {}, a.selected) === true ? 1 : 0);
    }, 0);

    if (currentIndex + 1 < total) {
      setCurrentIndex(currentIndex + 1);
      setSelected(null);
      setTimeLeft(settings.timePerQuestion);
    } else {
      setFinished(true);
      haptic.finish();
      clearInterval(timerRef.current);
      clearProgress();
      if (!topicMode) markSeenIds(code, selectedIndicesRef.current);
      trackQuizEvent('quiz_completed', { course: code, score: finalCorrectCount, total, timeSpent: Math.floor((Date.now() - startTime.current) / 1000), revealed: true });
      trackSessionTerminated({ quiz_id: code, last_completed_step: total, total_steps: total });
      const user = getUser();
      if (user) {
        setTimeout(() => handleAutoSave(finalCorrectCount, total), 100);
      } else {
        setShowSaveModal(true);
      }
    }
  }

  function handleNext(timedOut = false, forced = null) {
    if (forced == null && !canSubmit && !timedOut) return;
    clearInterval(timerRef.current);
    playClick();

    const answered = forced ?? selected ?? null;
    const newAnswers = [...answers, { selected: answered, questionIndex: currentIndex, question: question.question, options: question.options, type: qType, correctKey: question?.correct_answer ?? question?.blankAnswers ?? null }];
    setAnswers(newAnswers);

    // Telemetry per answer (single-answer formats only)
    if (answered != null && question && ['sba', 'tf', 'image'].includes(qType)) {
      const correctAns = String(question.correct_answer).toLowerCase();
      const selectedOpt = String(answered).toLowerCase();
      const correctIndex = question.options ? Object.keys(question.options).findIndex(k => String(k).toLowerCase() === correctAns) : -1;
      const selectedIndex = question.options ? Object.keys(question.options).findIndex(k => k === answered) : -1;
      const timeSpent = settings.timePerQuestion - timeLeft;
      trackAnswerSubmitted({
        question_id: question._id || question.id || `${question.question?.slice(0, 30)}`,
        is_correct: gradeAnswer(question, answered),
        time_spent_sec: Math.max(1, timeSpent),
        selected_option_index: selectedIndex,
        correct_option_index: correctIndex,
        course_code: code,
      });
    }

    const finalCorrectCount = newAnswers.reduce((count, a) => {
      const q = questions[a.questionIndex];
      return count + (gradeAnswer(q || {}, a.selected) === true ? 1 : 0);
    }, 0);
    const finalWrongCount = newAnswers.reduce((count, a) => {
      const q = questions[a.questionIndex];
      const blank = a.selected == null || a.selected === '' || (typeof a.selected === 'object' && Object.keys(a.selected).length === 0);
      return count + (!blank && gradeAnswer(q || {}, a.selected) === false ? 1 : 0);
    }, 0);
    const finalScore = settings.negMark ? Math.max(0, finalCorrectCount - finalWrongCount) : finalCorrectCount;

    if (isDrill) {
      const ok = gradeAnswer(question || {}, answered);
      setStreak(prev => {
        const next = ok ? prev + 1 : 0;
        setBestStreak(b => Math.max(b, next));
        return next;
      });
      if (ok) { playCorrect(); haptic.success(); } else { playWrong(); haptic.error(); }
    }

    if (currentIndex + 1 < total) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setSelected(null);
      setTimeLeft(settings.timePerQuestion);
    } else {
      setFinished(true);
      haptic.finish();
      clearInterval(timerRef.current);
      clearProgress();
      if (!topicMode) markSeenIds(code, selectedIndicesRef.current);
      trackQuizEvent('quiz_completed', { course: code, score: finalScore, total, timeSpent: Math.floor((Date.now() - startTime.current) / 1000), negMark: settings.negMark });
      trackSessionTerminated({ quiz_id: code, last_completed_step: total, total_steps: total });
      const user = getUser();
      if (user) {
        setTimeout(() => handleAutoSave(finalScore, total), 100);
      } else {
        setShowSaveModal(true);
      }
    }
  }

  const STREAK_MODAL_KEY = 'apex_streak_modal_last_shown'

  function shouldShowStreakModal(data) {
    try {
      if (!data || !data.streak || data.streak < 2) return false
      const now = Date.now()
      const last = Number(localStorage.getItem(STREAK_MODAL_KEY) || 0)
      if (data.pointsEarned > 0 || now - last > 24 * 60 * 60 * 1000) {
        localStorage.setItem(STREAK_MODAL_KEY, String(now))
        return true
      }
      return false
    } catch {
      return data?.pointsEarned > 0
    }
  }

  async function handleAutoSave(scoreOverride, totalOverride) {
    const elapsedSecs = Math.floor((Date.now() - startTime.current) / 1000);
    const user = getUser();
    try {
      const res = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          course: code,
          score: scoreOverride ?? correctCount,
          total: totalOverride ?? total,
          timeSpent: elapsedSecs,
          questionLimit: settings.questionLimit,
          timePerQuestion: settings.timePerQuestion,
        }),
      });
      if (!res.ok) {
        const data = await res.json()
        console.warn('Score save failed:', data)
        return;
      }
      const data = await res.json()
      if (data && (data.streak != null || data.pointsEarned > 0)) {
        setStreakInfo(data)
        if (shouldShowStreakModal(data)) {
          setShowStreakModal(true)
        }
      }
      clearProgress();
      setSaved(true);
    } catch { setSaved(true) }
  }

  function handleDownload() {
    if (!shareCardUrl) return
    const a = document.createElement('a')
    a.href = shareCardUrl
    a.download = 'apex-score.png'
    a.click()
    trackEvent('download_click', { filename: 'apex-score.png', source: 'quiz' })
  }

  async function handleShare() {
    const comment = shareCommentRef.current || `I scored ${correctCount}/${total} on ${code}!`
    const text = `${comment}\n\nDownload Apex 👉 https://quiz.apex.app`

    try {
      if (!shareCardUrl) throw new Error('no card')
      const blob = await (await fetch(shareCardUrl)).blob()
      const file = new File([blob], 'apex-score.png', { type: 'image/png' })

      if (navigator.share && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'My Apex Score', text })
        return
      }
    } catch {}

    const wa = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`
    window.open(wa, '_blank')
  }

  function handleRestart() {
    playClick();
    clearProgress();
    postedTopicDone.current = false;
    setQuizStarted(false);
    setCurrentIndex(0);
    setSelected(null);
    setAnswers([]);
    setFinished(false);
    setRevealAnswer(false);
    setSaved(false);
    setPlayerName('');
    setPlayerSchool('');
    setStreak(0);
    setBestStreak(0);
    startTime.current = Date.now();
  }

  function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}m ${s}s`;
  }

  // ─────────── RESULT / STATS SCREEN ───────────
  if (finished) {
    const emoji = pct >= 80 ? '🎉' : pct >= 50 ? '👍' : '💪';
    const msg = pct >= 80 ? 'Excellent!' : pct >= 50 ? 'Good effort!' : 'Keep studying!';

    return (
      <div className="flex min-h-dvh flex-col bg-background px-5 pb-24 pt-6">
        <div className="mx-auto w-full max-w-lg space-y-6">
          {cheatWarning && (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-yellow-100 p-3 text-sm text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">
              <AlertTriangle className="size-4 shrink-0" />
              {cheatWarning}
            </div>
          )}

          {topicMode && (
            <div className={'rounded-2xl border p-4 text-center ' + (pct >= TOPIC_PASS_PCT ? 'border-green-500/40 bg-green-500/10' : 'border-red-500/40 bg-red-500/10')}>
              {pct >= TOPIC_PASS_PCT ? (
                <>
                  <p className="text-sm font-extrabold text-green-600 dark:text-green-400">Passed — topic checked off ✓</p>
                  <Link href={autocheck ? `/${String(code).toLowerCase().replace(/\s+/g, '')}/${encodeURIComponent(topicId)}` : `/courses/${code.toLowerCase()}/quiz`} className="mt-2 inline-block text-xs font-bold text-primary">
                    {autocheck ? 'Back to topic' : 'Back to quiz setup'}
                  </Link>
                </>
              ) : (
                <>
                  <p className="text-sm font-extrabold text-red-500">Scored {pct}% — {TOPIC_PASS_PCT}%+ needed to check this topic off.</p>
                  <p className="mt-1 text-xs text-muted-foreground">Retry the quiz or study the topic, then come back.</p>
                </>
              )}
            </div>
          )}

          {streakInfo?.pointsEarned > 0 && (
            <div className="space-y-2">
              {streakInfo.bonuses?.map((b, i) => (
                <div key={i} className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500/15 to-pink-500/15 p-3 text-sm font-semibold text-orange-600 dark:text-orange-400">
                  <Flame className="size-4 shrink-0" />
                  {b.message} +{b.points} points added!
                </div>
              ))}
              {streakInfo.streak > 0 && (
                <div className="text-center text-xs font-medium text-muted-foreground">
                  Current streak: <span className="font-bold text-orange-500">{streakInfo.streak} days</span> · Total points: {streakInfo.points}
                </div>
              )}
            </div>
          )}

          <StreakModal open={showStreakModal} streakInfo={streakInfo} onClose={() => setShowStreakModal(false)} />

          <Card className="py-10 text-center">
            <div className="space-y-4">
              <div className="text-7xl">{emoji}</div>
              <p className="text-sm text-muted-foreground">Your Score</p>
              <p className="text-6xl font-bold tracking-tight">
                {correctCount}<span className="text-2xl font-medium text-muted-foreground">/{total}</span>
              </p>
              <p className="text-lg font-semibold">{msg}</p>
            </div>
          </Card>

          <Card className="divide-y p-0">
            {bestStreak > 1 && (
              <div className="flex items-center justify-between p-4">
                <span className="text-sm text-muted-foreground">Best Streak</span>
                <span className="text-sm font-bold text-orange-500">🔥 {bestStreak}</span>
              </div>
            )}
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Time Spent</span>
              <span className="text-sm font-bold text-orange-500">{formatTime(elapsedSeconds)}</span>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Questions Answered</span>
              <span className="text-sm font-bold">{totalAnswered}/{total}</span>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Correct Answers</span>
              <span className="text-sm font-bold text-green-500">{correctCount}</span>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Wrong Answers</span>
              <span className="text-sm font-bold text-red-500">{totalAnswered - correctCount}</span>
            </div>
            {settings.negMark && (
              <div className="flex items-center justify-between bg-red-500/5 p-4">
                <span className="text-sm text-muted-foreground">Negative marking (−1 each)</span>
                <span className="text-sm font-bold text-red-500">{correctCount} − {wrongCount} = {adjustedScore}</span>
              </div>
            )}
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Percentage</span>
              <span className={`text-sm font-bold ${pct >= 80 ? 'text-green-500' : pct >= 50 ? 'text-orange-500' : 'text-red-500'}`}>{pct}%</span>
            </div>
            {ungradedCount > 0 && (
              <div className="flex items-center justify-between p-4">
                <span className="text-sm text-muted-foreground">Written / clinical</span>
                <span className="text-sm font-bold">{ungradedCount} for self-review</span>
              </div>
            )}
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Course</span>
              <span className="text-sm font-medium">{code}</span>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-sm text-muted-foreground">Time/Question</span>
              <span className="text-sm font-bold">{settings.timePerQuestion}s</span>
            </div>
          </Card>

          <Button
            className="w-full py-6 text-base font-bold"
            onClick={() => {
              const reviewAnswers = answers.map((a) => {
                const q = questions[a.questionIndex];
                const isCorrect = isAnswerCorrect(a.selected, q?.correct_answer);
                return { ...a, correctKey: q?.correct_answer, isCorrect };
              });
              sessionStorage.setItem('apex_review', JSON.stringify({ answers: reviewAnswers, questions, code }))
              router.push(`/courses/${code.toLowerCase()}/quiz/review`)
            }}
          >
            REVIEW ANSWERS
          </Button>

          {!saved && showSaveModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-5 backdrop-blur-sm">
              <Card className="w-full max-w-sm space-y-4 py-8 text-center">
                <div className="text-5xl">🏆</div>
                <h3 className="text-xl font-bold">Save Your Score</h3>
                <p className="px-4 text-sm text-muted-foreground">
                  Sign in to save your result to the leaderboard.
                </p>
                <div className="space-y-2 px-6 pt-2">
                  <Link href="/auth" className="block">
                    <Button className="w-full py-5 text-sm font-semibold">Sign In</Button>
                  </Link>
                  <Button variant="ghost" className="w-full" onClick={() => setShowSaveModal(false)}>
                    Skip
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {saved && (
            <p className="text-center text-sm font-semibold text-green-500">
              ✓ Saved! Check the leaderboard.
            </p>
          )}

          {shareCardUrl && (
            <div className="text-center">
              <img src={shareCardUrl} alt="Score card" className="mx-auto max-w-full rounded-2xl shadow-lg" />
            </div>
          )}

          <div className="flex gap-3">
            <div className="relative flex-1">
              <Button
                variant="outline"
                className="w-full py-5 text-sm font-semibold"
                onClick={() => setShowShareOptions(!showShareOptions)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                </svg>
                Share
              </Button>

              {showShareOptions && (
                <div className="absolute bottom-full left-1/2 z-10 mb-2 flex w-48 -translate-x-1/2 flex-col gap-0.5 rounded-2xl border bg-card p-1.5 shadow-lg animate-in fade-in slide-in-from-bottom-2">
                  <button
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                    onClick={() => { handleDownload(); setShowShareOptions(false) }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="7 10 12 15 17 10"/>
                      <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    Download Image
                  </button>
                  <button
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                    onClick={() => { handleShare(); setShowShareOptions(false) }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                    </svg>
                    Share
                  </button>
                </div>
              )}
            </div>
            <Button variant="outline" className="flex-1 py-5 text-sm font-semibold" onClick={handleRestart}>
              Try Again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ─────────── QUIZ SCREEN ───────────
  return (
    <div className="flex min-h-dvh flex-col bg-background px-5 pb-24 pt-6">
      <div className="mx-auto w-full max-w-lg">
        {cheatWarning && (
          <div className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-yellow-100 p-2 text-xs text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">
            <AlertTriangle className="size-3.5 shrink-0" />
            {cheatWarning}
          </div>
        )}

        {/* Top bar */}
        <div className="mb-5 flex items-center justify-between">
          <Link href={`/courses/${code.toLowerCase()}`} className="flex size-10 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/80">
            <ChevronLeft className="size-4" />
          </Link>
          <h1 className="text-lg font-bold">{code}</h1>
          <div className="flex items-center gap-2">
            {isDrill && streak > 1 && (
              <div className="flex items-center gap-1 rounded-full bg-orange-500/15 px-3 py-1.5 font-bold text-orange-500">
                <Flame className="size-4" />
                <span>{streak}</span>
              </div>
            )}
            <div className="flex items-center gap-2 rounded-full bg-red-50 px-3 py-1.5 font-semibold text-red-500">
              <Clock className="size-4" />
              <span>{timeLeft}s</span>
            </div>
          </div>
        </div>

        {/* Progress */}
        <p className="mb-2 text-sm text-muted-foreground">Question {currentIndex + 1}/{total}</p>
        <div className="mb-6 h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all duration-400 ease-out"
            style={{
              width: `${(currentIndex / total) * 100}%`,
              background: 'linear-gradient(90deg, #ff9f43, #ff4757)',
            }}
          />
        </div>

        {/* Question */}
        <Card className="mb-6 flex min-h-[120px] flex-col items-center justify-center gap-3 px-7 py-9 text-center">
          <p className="text-base font-medium leading-relaxed">{question.question}</p>
          {qType !== 'sba' && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              {({tf: 'True / False', multi: 'Pick all that apply', fib: 'Type the answer', match: 'Matching · EMQ', mtf: 'True or False each', image: 'Image question', assertion: 'Assertion–Reason', case: 'Case-based', saq: `Short answer${question.marks ? ` · ${question.marks} marks` : ''}`, essay: `Essay${question.marks ? ` · ${question.marks} marks` : ''}`, meq: 'Staged case · MEQ', spotter: 'Spotter station', osce: `OSCE station${question.station?.minutes ? ` · ${question.station.minutes} min` : ''}`, audio: 'Listen, then answer', viva: 'Viva practice'})[qType] || qType}
            </span>
          )}
        </Card>

        {/* Code block */}
        {question.code && (
          <CodeBlock code={question.code} />
        )}

        {/* Every format renders through the same engine as the author preview. */}
        <div className="mb-6">
          <QuestionRenderer
            key={`${code}-${currentIndex}-${question.id || question._id || 'q'}`}
            q={question}
            value={selected}
            onChange={setSelected}
            onPick={isDrill ? handleQuickPick : undefined}
            revealed={revealAnswer}
          />
        </div>

        {/* Explanation */}
        {revealAnswer && question.explanation && (
          <div className="mb-6 rounded-2xl border-l-4 border-primary bg-muted/50 p-4">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-primary">Explanation</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{question.explanation}</p>
          </div>
        )}

        {/* Action */}
        {revealAnswer ? (
          <Button className="w-full py-6 text-base font-bold" onClick={handleNextAfterReveal}>
            {currentIndex + 1 < total ? 'NEXT' : 'FINISH'}
          </Button>
        ) : (
          <div className="space-y-3">
            <Button
              className="w-full py-6 text-base font-bold"
              disabled={!canSubmit}
              onClick={handleNext}
            >
              {currentIndex + 1 < total ? 'NEXT' : 'FINISH'}
            </Button>
            {!selected && !revealAnswer && !isDrill && (
              <button
                onClick={handleShowAnswer}
                className="block w-full text-center text-sm font-semibold text-orange-500 underline underline-offset-3 opacity-80 transition-opacity hover:opacity-100"
              >
                Show Answer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

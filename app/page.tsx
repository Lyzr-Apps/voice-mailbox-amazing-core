'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Mic, MicOff, PhoneOff, Mail, CheckCircle, Loader2, Volume2, Radio, User, Bot, Inbox, Shield } from 'lucide-react'

// ---- Theme ----
const THEME_VARS: React.CSSProperties & Record<string, string> = {
  '--background': '160 35% 96%',
  '--foreground': '160 35% 8%',
  '--card': '160 30% 99%',
  '--card-foreground': '160 35% 8%',
  '--primary': '160 85% 35%',
  '--primary-foreground': '0 0% 100%',
  '--secondary': '160 30% 93%',
  '--secondary-foreground': '160 35% 12%',
  '--accent': '45 95% 50%',
  '--accent-foreground': '160 35% 8%',
  '--destructive': '0 84% 60%',
  '--muted': '160 25% 90%',
  '--muted-foreground': '160 25% 40%',
  '--border': '160 28% 88%',
  '--input': '160 25% 85%',
  '--ring': '160 85% 35%',
  '--radius': '0.875rem',
}

// ---- Interfaces ----
interface Transcript {
  role: 'user' | 'agent'
  text: string
  timestamp: string
}

interface DiscussedEmail {
  sender: string
  subject: string
  snippet: string
  timestamp: string
}

type VoiceStatus = 'ready' | 'connecting' | 'listening' | 'speaking' | 'error'

// ---- Sample Data ----
const SAMPLE_TRANSCRIPTS: Transcript[] = [
  { role: 'user', text: 'What emails do I have today?', timestamp: '10:32 AM' },
  { role: 'agent', text: 'You have 5 new emails today. The most important one is from Sarah Chen regarding the Q4 budget review. There is also a meeting invitation from David Park for the product sync tomorrow at 2 PM. Would you like me to read any of them in detail?', timestamp: '10:32 AM' },
  { role: 'user', text: 'Read me the one from Sarah about the budget.', timestamp: '10:33 AM' },
  { role: 'agent', text: 'Sarah Chen writes: "Hi, I have completed the Q4 budget analysis. Revenue targets are on track at 94% completion. However, the marketing spend is 12% over budget. I have attached a breakdown spreadsheet. Can we discuss this in our Friday meeting?" Would you like to reply?', timestamp: '10:33 AM' },
  { role: 'user', text: 'Yes, reply saying I will review the spreadsheet and we can discuss Friday.', timestamp: '10:34 AM' },
  { role: 'agent', text: 'Done. I have sent a reply to Sarah Chen saying: "Thanks Sarah, I will review the spreadsheet and we can discuss the details in our Friday meeting." The email has been sent successfully.', timestamp: '10:34 AM' },
]

const SAMPLE_EMAILS: DiscussedEmail[] = [
  { sender: 'Sarah Chen', subject: 'Q4 Budget Review', snippet: 'Revenue targets at 94% completion, marketing spend 12% over budget...', timestamp: '9:15 AM' },
  { sender: 'David Park', subject: 'Product Sync - Tomorrow 2PM', snippet: 'Invitation to discuss roadmap priorities for next sprint...', timestamp: '8:42 AM' },
  { sender: 'Lisa Wang', subject: 'Design System Updates', snippet: 'New component library is ready for review, includes 15 new components...', timestamp: '8:10 AM' },
]

// ---- Helpers ----
function float32ToPCM16(float32: Float32Array): Int16Array {
  const pcm16 = new Int16Array(float32.length)
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]))
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
  }
  return pcm16
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function getCurrentTime(): string {
  const now = new Date()
  return now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

// ---- Status Label Component ----
function StatusLabel({ status }: { status: VoiceStatus }) {
  const config: Record<VoiceStatus, { label: string; color: string }> = {
    ready: { label: 'Ready', color: 'text-muted-foreground' },
    connecting: { label: 'Connecting...', color: 'text-amber-600' },
    listening: { label: 'Listening...', color: 'text-emerald-600' },
    speaking: { label: 'Speaking...', color: 'text-blue-600' },
    error: { label: 'Error - Try Again', color: 'text-destructive' },
  }
  const { label, color } = config[status]
  return (
    <div className="flex items-center gap-2 justify-center mt-4">
      {status === 'connecting' && <Loader2 className="h-4 w-4 animate-spin text-amber-600" />}
      {status === 'listening' && (
        <span className="relative flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
        </span>
      )}
      {status === 'speaking' && <Volume2 className="h-4 w-4 text-blue-600 animate-pulse" />}
      {status === 'ready' && <Radio className="h-4 w-4 text-muted-foreground" />}
      {status === 'error' && <Shield className="h-4 w-4 text-destructive" />}
      <span className={`text-sm font-medium tracking-tight ${color}`}>{label}</span>
    </div>
  )
}

// ---- Transcript Bubble ----
function TranscriptBubble({ item }: { item: Transcript }) {
  const isUser = item.role === 'user'
  return (
    <div className={`flex gap-3 mb-4 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${isUser ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'}`}>
        {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </div>
      <div className={`max-w-[80%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${isUser ? 'bg-primary text-primary-foreground rounded-tr-md' : 'bg-white/75 backdrop-blur-md border border-white/20 text-foreground rounded-tl-md shadow-sm'}`}>
          {item.text}
        </div>
        <span className={`text-[11px] text-muted-foreground mt-1 block ${isUser ? 'text-right' : 'text-left'} px-1`}>
          {item.timestamp}
        </span>
      </div>
    </div>
  )
}

// ---- Email Card ----
function EmailCard({ email }: { email: DiscussedEmail }) {
  return (
    <div className="p-4 rounded-xl bg-white/60 backdrop-blur-md border border-white/20 shadow-sm hover:shadow-md transition-all duration-300 hover:bg-white/80">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Mail className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground tracking-tight">{email.sender}</p>
            <p className="text-xs text-muted-foreground">{email.timestamp}</p>
          </div>
        </div>
      </div>
      <p className="text-sm font-medium text-foreground mb-1 tracking-tight">{email.subject}</p>
      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{email.snippet}</p>
    </div>
  )
}

// ---- Waveform Bar ----
function WaveformBar({ delay }: { delay: number }) {
  const [scale, setScale] = useState(0.3)

  useEffect(() => {
    const interval = setInterval(() => {
      setScale(prev => prev <= 0.3 ? 1 : 0.3)
    }, 600)
    const timeout = setTimeout(() => {
      setScale(1)
    }, delay)
    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
    }
  }, [delay])

  return (
    <div
      className="w-[3px] rounded-full bg-white/80 transition-transform duration-300"
      style={{ height: '100%', transform: `scaleY(${scale})` }}
    />
  )
}

// ---- Waveform Bars ----
function WaveformBars({ active }: { active: boolean }) {
  if (!active) return null
  const bars = [0, 1, 2, 3, 4, 5, 6]
  return (
    <div className="flex items-center gap-[3px] h-8 justify-center">
      {bars.map((bar) => (
        <WaveformBar key={bar} delay={bar * 100} />
      ))}
    </div>
  )
}

// ---- Agent Info Footer ----
function AgentInfoFooter({ status }: { status: VoiceStatus }) {
  return (
    <div className="mt-6 p-4 rounded-xl bg-white/40 backdrop-blur-md border border-white/20">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
            <Bot className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground tracking-tight">Voice Email Agent</p>
            <p className="text-xs text-muted-foreground">Real-time voice assistant for Gmail</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${status === 'listening' || status === 'speaking' ? 'bg-emerald-500' : status === 'connecting' ? 'bg-amber-500 animate-pulse' : status === 'error' ? 'bg-red-500' : 'bg-gray-400'}`} />
          <span className="text-xs text-muted-foreground capitalize">{status === 'ready' ? 'Idle' : status === 'connecting' ? 'Connecting' : status === 'listening' ? 'Active' : status === 'speaking' ? 'Active' : 'Error'}</span>
        </div>
      </div>
    </div>
  )
}

// ---- Main Page ----
export default function Page() {
  const [sessionActive, setSessionActive] = useState(false)
  const [status, setStatus] = useState<VoiceStatus>('ready')
  const [transcripts, setTranscripts] = useState<Transcript[]>([])
  const [discussedEmails, setDiscussedEmails] = useState<DiscussedEmail[]>([])
  const [isMuted, setIsMuted] = useState(false)
  const [showSample, setShowSample] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  // Audio refs
  const wsRef = useRef<WebSocket | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const sampleRateRef = useRef<number>(24000)
  const nextPlayTimeRef = useRef<number>(0)
  const silentGainRef = useRef<GainNode | null>(null)
  const isMutedRef = useRef(false)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)

  // Keep mute ref in sync
  useEffect(() => {
    isMutedRef.current = isMuted
  }, [isMuted])

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcripts, showSample])

  // Parse agent transcript for email mentions
  const extractEmailsFromTranscript = useCallback((text: string) => {
    const senderMatch = text.match(/from\s+([A-Z][a-z]+\s+[A-Z][a-z]+)/i)
    if (senderMatch) {
      const sender = senderMatch[1]
      const subjectMatch = text.match(/(?:regarding|about|re:)\s+(.+?)(?:\.|,|$)/i)
      const subject = subjectMatch ? subjectMatch[1].slice(0, 60) : 'Email Discussion'
      const snippet = text.slice(0, 120)

      setDiscussedEmails(prev => {
        const exists = prev.some(e => e.sender === sender && e.subject === subject)
        if (exists) return prev
        return [...prev, { sender, subject, snippet, timestamp: getCurrentTime() }]
      })
    }
  }, [])

  // Play audio chunk sequentially
  const playAudioChunk = useCallback((base64Audio: string, ac: AudioContext) => {
    try {
      const binaryStr = atob(base64Audio)
      const bytes = new Uint8Array(binaryStr.length)
      for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i)
      const pcm16 = new Int16Array(bytes.buffer)
      const float32 = new Float32Array(pcm16.length)
      for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i] / 32768

      const buffer = ac.createBuffer(1, float32.length, sampleRateRef.current)
      buffer.getChannelData(0).set(float32)
      const sourceNode = ac.createBufferSource()
      sourceNode.buffer = buffer
      sourceNode.connect(ac.destination)

      const now = ac.currentTime
      const startTime = Math.max(nextPlayTimeRef.current, now)
      sourceNode.start(startTime)
      nextPlayTimeRef.current = startTime + buffer.duration

      sourceNode.onended = () => {
        if (nextPlayTimeRef.current <= ac.currentTime + 0.1) {
          setStatus('listening')
        }
      }
    } catch (err) {
      console.error('Audio playback error:', err)
    }
  }, [])

  // Start voice session
  const startSession = useCallback(async () => {
    setStatus('connecting')
    setErrorMessage('')
    try {
      const res = await fetch('https://voice-sip.studio.lyzr.ai/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: '698ef624bcd54467497792a8' }),
      })
      const data = await res.json()
      sampleRateRef.current = data.audioConfig?.sampleRate || 24000

      const ac = new AudioContext({ sampleRate: sampleRateRef.current })
      audioContextRef.current = ac
      nextPlayTimeRef.current = ac.currentTime

      // Silent gain to prevent echo
      const silentGain = ac.createGain()
      silentGain.gain.value = 0
      silentGain.connect(ac.destination)
      silentGainRef.current = silentGain

      // Get microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: sampleRateRef.current,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      })
      streamRef.current = stream
      const source = ac.createMediaStreamSource(stream)
      const processor = ac.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor

      // WebSocket
      const ws = new WebSocket(data.wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        setSessionActive(true)
        setStatus('listening')
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === 'audio' && msg.audio) {
            setStatus('speaking')
            if (audioContextRef.current) {
              playAudioChunk(msg.audio, audioContextRef.current)
            }
          } else if (msg.type === 'transcript') {
            const newEntry: Transcript = {
              role: msg.role === 'user' ? 'user' : 'agent',
              text: msg.text || '',
              timestamp: getCurrentTime(),
            }
            setTranscripts(prev => [...prev, newEntry])
            if (msg.role !== 'user' && msg.text) {
              extractEmailsFromTranscript(msg.text)
            }
          } else if (msg.type === 'thinking') {
            setStatus('speaking')
          } else if (msg.type === 'clear') {
            nextPlayTimeRef.current = audioContextRef.current?.currentTime || 0
          } else if (msg.type === 'error') {
            console.error('Voice error:', msg)
            setStatus('error')
            setErrorMessage(msg.message || 'Voice session error')
          }
        } catch (parseErr) {
          console.error('Message parse error:', parseErr)
        }
      }

      ws.onclose = () => {
        stopSession()
      }

      ws.onerror = () => {
        setStatus('error')
        setErrorMessage('WebSocket connection failed')
      }

      // Process mic audio
      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN && !isMutedRef.current) {
          const pcmData = e.inputBuffer.getChannelData(0)
          const pcm16 = float32ToPCM16(pcmData)
          const base64 = arrayBufferToBase64(pcm16.buffer)
          ws.send(JSON.stringify({ type: 'audio', audio: base64, sampleRate: sampleRateRef.current }))
        }
      }

      // Connect processor to silent gain (NOT to ac.destination)
      source.connect(processor)
      processor.connect(silentGain)
    } catch (err) {
      console.error('Session start error:', err)
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start session')
    }
  }, [playAudioChunk, extractEmailsFromTranscript])

  // Stop session
  const stopSession = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }
    silentGainRef.current = null
    nextPlayTimeRef.current = 0
    setSessionActive(false)
    setStatus('ready')
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close()
      if (processorRef.current) processorRef.current.disconnect()
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop())
      if (audioContextRef.current) audioContextRef.current.close()
    }
  }, [])

  const displayTranscripts = showSample ? SAMPLE_TRANSCRIPTS : transcripts
  const displayEmails = showSample ? SAMPLE_EMAILS : discussedEmails

  return (
    <div style={{ ...THEME_VARS, letterSpacing: '-0.01em' }} className="min-h-screen bg-background font-sans">
      {/* Gradient Background Layer */}
      <div className="fixed inset-0 pointer-events-none" style={{ background: 'linear-gradient(135deg, hsl(160 40% 94%) 0%, hsl(180 35% 93%) 30%, hsl(160 35% 95%) 60%, hsl(140 40% 94%) 100%)' }} />

      <div className="relative z-10 min-h-screen">
        {/* Header */}
        <header className="sticky top-0 z-50 backdrop-blur-2xl bg-white/60 border-b border-white/20 shadow-sm">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <Mail className="h-5 w-5 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-foreground tracking-tight leading-tight">VoiceMail Assistant</h1>
                <p className="text-xs text-muted-foreground">Hands-free email management</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {/* Sample Data Toggle */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Sample Data</span>
                <Switch checked={showSample} onCheckedChange={setShowSample} />
              </div>
              {/* Gmail Connected Badge */}
              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 gap-1.5">
                <CheckCircle className="h-3 w-3" />
                Gmail Connected
              </Badge>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          {/* Voice Control Hero Section */}
          <div className="flex flex-col items-center mb-8">
            {/* Voice Button */}
            <div className="relative">
              {/* Pulse rings when active */}
              {sessionActive && status !== 'error' && (
                <>
                  <div className="absolute inset-0 rounded-full bg-primary/20 animate-ping" style={{ animationDuration: '2s' }} />
                  <div className="absolute -inset-3 rounded-full bg-primary/10 animate-pulse" style={{ animationDuration: '1.5s' }} />
                  <div className="absolute -inset-6 rounded-full bg-primary/5 animate-pulse" style={{ animationDuration: '2.5s' }} />
                </>
              )}

              <button
                onClick={sessionActive ? stopSession : startSession}
                disabled={status === 'connecting'}
                className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1 transition-all duration-500 shadow-xl focus:outline-none focus:ring-4 focus:ring-ring/30 disabled:opacity-60 disabled:cursor-not-allowed ${sessionActive ? 'bg-destructive hover:bg-destructive/90 shadow-red-500/20' : 'bg-primary hover:bg-primary/90 hover:shadow-2xl shadow-emerald-500/25 hover:scale-105'}`}
              >
                {status === 'connecting' ? (
                  <Loader2 className="h-8 w-8 text-white animate-spin" />
                ) : sessionActive ? (
                  <>
                    <WaveformBars active={status === 'listening' || status === 'speaking'} />
                    <PhoneOff className="h-6 w-6 text-white" />
                  </>
                ) : (
                  <>
                    <Mic className="h-8 w-8 text-white" />
                    <span className="text-[10px] text-white/80 font-medium uppercase tracking-wider">Start</span>
                  </>
                )}
              </button>
            </div>

            {/* Status */}
            <StatusLabel status={status} />

            {/* Session Controls */}
            {sessionActive && (
              <div className="flex items-center gap-4 mt-4">
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${isMuted ? 'bg-destructive/10 text-destructive border border-destructive/20' : 'bg-secondary text-secondary-foreground border border-border hover:bg-secondary/80'}`}
                >
                  {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  onClick={stopSession}
                  className="flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium bg-destructive text-white hover:bg-destructive/90 transition-all duration-300 shadow-md shadow-red-500/15"
                >
                  <PhoneOff className="h-4 w-4" />
                  End Session
                </button>
              </div>
            )}

            {/* Error message */}
            {status === 'error' && errorMessage && (
              <p className="mt-3 text-sm text-destructive bg-destructive/10 px-4 py-2 rounded-xl border border-destructive/20">
                {errorMessage}
              </p>
            )}

            {/* Instructions when not active and no sample */}
            {!sessionActive && !showSample && transcripts.length === 0 && (
              <div className="mt-6 text-center max-w-md">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Tap the button above to start a voice session. You can ask about your emails, have them read aloud, compose replies, and more -- all with your voice.
                </p>
              </div>
            )}
          </div>

          {/* Two-Column Layout: Transcript + Emails */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Transcript Panel */}
            <div className="lg:col-span-2">
              <Card className="bg-white/60 backdrop-blur-2xl border border-white/20 shadow-lg overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                      <Volume2 className="h-4 w-4 text-primary" />
                      Live Transcript
                    </CardTitle>
                    {displayTranscripts.length > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {displayTranscripts.length} messages
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[400px] pr-2">
                    {displayTranscripts.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full py-16 text-center">
                        <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                          <Inbox className="h-8 w-8 text-muted-foreground" />
                        </div>
                        <p className="text-sm font-medium text-foreground mb-1">No conversation yet</p>
                        <p className="text-xs text-muted-foreground max-w-xs">Start a voice session to begin your email conversation. Your transcript will appear here.</p>
                      </div>
                    ) : (
                      <div className="space-y-1 py-2">
                        {displayTranscripts.map((item, i) => (
                          <TranscriptBubble key={`${item.role}-${i}`} item={item} />
                        ))}
                        <div ref={transcriptEndRef} />
                      </div>
                    )}
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>

            {/* Sidebar: Discussed Emails */}
            <div className="lg:col-span-1">
              <Card className="bg-white/60 backdrop-blur-2xl border border-white/20 shadow-lg overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2">
                      <Mail className="h-4 w-4 text-primary" />
                      Recent Emails
                    </CardTitle>
                    {displayEmails.length > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {displayEmails.length}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[400px]">
                    {displayEmails.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full py-16 text-center">
                        <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center mb-3">
                          <Mail className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <p className="text-sm font-medium text-foreground mb-1">No emails discussed</p>
                        <p className="text-xs text-muted-foreground max-w-[180px]">Emails mentioned during your conversation will show here.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {displayEmails.map((email, i) => (
                          <EmailCard key={`${email.sender}-${i}`} email={email} />
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Agent Info Footer */}
          <AgentInfoFooter status={status} />
        </main>
      </div>
    </div>
  )
}

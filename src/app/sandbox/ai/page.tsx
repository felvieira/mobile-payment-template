'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

const KINDS = { text: 'Texto', image: 'Imagem', video: 'Vídeo', speech: 'Voz', transcription: 'Transcrição' }
type Kind = keyof typeof KINDS

interface Run {
  id: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  urls: string[]
  error: string | null
}

async function read(response: Response) {
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error ?? 'Não foi possível concluir. Tente de novo.')
  return body
}

export default function AiSandboxPage() {
  const [kind, setKind] = useState<Kind>('text')
  const [prompt, setPrompt] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [aspectRatio, setAspectRatio] = useState('16:9')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [urls, setUrls] = useState<string[]>([])
  const [error, setError] = useState('')

  async function generate() {
    if (kind === 'transcription') {
      const form = new FormData()
      form.set('file', file!)
      setText((await read(await fetch('/api/ai/transcribe', { method: 'POST', body: form }))).text)
      return
    }
    const post = (path: string, body: unknown) =>
      fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

    if (kind === 'text') {
      const response = await post('/api/ai/chat', { messages: [{ role: 'user', content: prompt }] })
      if (!response.ok) await read(response)
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        const { value } = part
        setText((current) => current + value)
      }
      return
    }

    let run: Run = await read(await post('/api/ai/runs', { kind, prompt, aspectRatio }))
    while (run.status === 'queued' || run.status === 'processing') {
      await new Promise((resolve) => setTimeout(resolve, 3000))
      run = await read(await fetch(`/api/ai/runs/${run.id}`))
    }
    if (run.error) throw new Error(run.error)
    setUrls(run.urls)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setText('')
    setUrls([])
    try {
      await generate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  function choose(next: string) {
    setKind(next as Kind)
    setText('')
    setUrls([])
    setError('')
  }

  return (
    <div className="container mx-auto max-w-2xl px-4 py-12">
      <Link href="/sandbox" className="text-sm text-muted-foreground hover:underline">
        Voltar ao sandbox
      </Link>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Testar IA</CardTitle>
          <p className="text-sm text-muted-foreground">As gerações são reais, cobradas pelo provedor e contam no limite do plano.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <Tabs value={kind} onValueChange={choose}>
            <TabsList className="h-auto w-full flex-wrap">
              {Object.entries(KINDS).map(([value, label]) => (
                <TabsTrigger key={value} value={value} disabled={busy}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <form onSubmit={submit} className="space-y-4">
            {kind === 'transcription' ? (
              <div className="space-y-2">
                <Label htmlFor="audio">Arquivo de áudio, até 25 MB</Label>
                <input
                  id="audio"
                  type="file"
                  accept="audio/*,video/*"
                  required
                  className="block w-full text-sm"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="prompt">{kind === 'speech' ? 'Texto para falar' : 'Pedido'}</Label>
                <Textarea id="prompt" required maxLength={4000} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
              </div>
            )}
            {kind === 'image' || kind === 'video' ? (
              <div className="space-y-2">
                <Label>Proporção</Label>
                <Select value={aspectRatio} onValueChange={setAspectRatio}>
                  <SelectTrigger aria-label="Proporção">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {['16:9', '9:16', '1:1', '4:3', '3:4'].map((value) => (
                      <SelectItem key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <Button type="submit" disabled={busy}>
              {busy ? 'Gerando…' : kind === 'transcription' ? 'Transcrever' : 'Gerar'}
            </Button>
          </form>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div aria-live="polite" className="space-y-4">
            {text && <p className="whitespace-pre-wrap text-sm">{text}</p>}
            {urls.map((url) =>
              kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element -- link temporário do bucket
                <img key={url} src={url} alt={prompt} className="w-full rounded-md" />
              ) : kind === 'video' ? (
                <video key={url} src={url} controls className="w-full rounded-md" />
              ) : (
                <audio key={url} src={url} controls className="w-full" />
              )
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

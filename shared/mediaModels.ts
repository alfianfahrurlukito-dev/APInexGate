import {
  IMAGE_DEFAULT_USD_PER_IMAGE,
  STT_USD_PER_SECOND,
  TTS_MAX_CHARS,
  TTS_USD_PER_CHAR,
} from './mediaPricing.js'

export type MediaModel = {
  id: string
  name: string
  provider: 'Image' | 'Voice'
  type: 'image' | 'stt' | 'tts'
  endpoint: string
  secondaryEndpoint?: string
  unit: 'image' | 'second' | 'character'
  unitLabel: string
  usdPerUnit: number
  maxUnits?: number
  note: string
}

/** Public media entries shown in the Models page and API reference. */
export const MEDIA_MODELS: MediaModel[] = [
  {
    id: 'grok-imagine-2',
    name: 'Grok Imagine 2',
    provider: 'Image',
    type: 'image',
    endpoint: 'POST /v1/images/generations',
    secondaryEndpoint: 'POST /v1/images/edits',
    unit: 'image',
    unitLabel: 'image',
    usdPerUnit: IMAGE_DEFAULT_USD_PER_IMAGE,
    note: 'Generate or edit images. Other APInex image model IDs are accepted too.',
  },
  {
    id: 'gemini-3.1-flash-image',
    name: 'Gemini 3.1 Flash Image',
    provider: 'Image',
    type: 'image',
    endpoint: 'POST /v1/images/generations',
    secondaryEndpoint: 'POST /v1/images/edits',
    unit: 'image',
    unitLabel: 'image',
    usdPerUnit: IMAGE_DEFAULT_USD_PER_IMAGE,
    note: 'Generate or edit images. Other APInex image model IDs are accepted too.',
  },
  {
    id: 'tools/voice/stt',
    name: 'Speech to Text',
    provider: 'Voice',
    type: 'stt',
    endpoint: 'POST /v1/tools/voice/stt',
    unit: 'second',
    unitLabel: 'second',
    usdPerUnit: STT_USD_PER_SECOND,
    note: 'Audio seconds are rounded up with a minimum of 1 second. Upstream model example: nova-3.',
  },
  {
    id: 'tools/voice/tts',
    name: 'Text to Speech',
    provider: 'Voice',
    type: 'tts',
    endpoint: 'POST /v1/tools/voice/tts',
    unit: 'character',
    unitLabel: 'character',
    usdPerUnit: TTS_USD_PER_CHAR,
    maxUnits: TTS_MAX_CHARS,
    note: `Up to ${TTS_MAX_CHARS.toLocaleString('en-US')} characters per request. Upstream model example: aura-2-thalia-en.`,
  },
]

export function formatUsdPerUnit(usd: number): string {
  const value = Number(usd)
  if (!Number.isFinite(value) || value <= 0) return '$0'
  return `$${value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`
}

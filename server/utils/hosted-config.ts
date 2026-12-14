import { X509Certificate } from 'node:crypto'
import { deploymentRefs } from '../../shared/deployment-targets'
import { writerConnectionAllowed } from '../services/writer-connection'

export interface HostedConfig {
  trustedWebOrigin: string
  clinicalWriterUrl: string
  clinicalWriterCa: string
  cspReportOnly: boolean
  inferenceDisabled: boolean
  storageProviderMode: string
  aiProviderMode: string
  insuranceProviderMode: string
  knowledgeProviderMode: string
  demoOpenaiApiKey?: string
  demoLiveInference?: boolean
  openaiApiKey: string
  openaiClinicalModel: string
  openaiKnowledgeModel: string
  openaiEmbeddingModel: string
  awsRegion: string
  awsS3Bucket: string
  awsS3Prefix: string
  awsRoleArn: string
  awsOidcAudience: string
  public: { demoEnabled: boolean, turnstileSiteKey: string, supabase: { url: string, key: string } }
}

const forbiddenKeys = [
  'NUXT_SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY',
  'AWS_PROFILE', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN',
  'AWS_WEB_IDENTITY_TOKEN_FILE', 'AWS_ROLE_ARN', 'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI',
  'AWS_CONTAINER_CREDENTIALS_FULL_URI', 'OPENAI_API_KEY',
  'LANGCHAIN_TRACING_V2', 'LANGCHAIN_API_KEY', 'LANGSMITH_TRACING', 'LANGSMITH_API_KEY',
]

export function validateHostedConfig(config: HostedConfig, env: NodeJS.ProcessEnv) {
  const demo = config.public.demoEnabled
  const target = demo ? 'demo' : 'staff'
  const ref = deploymentRefs[target]
  const problems: string[] = []
  const origin = URL.canParse(config.trustedWebOrigin) ? new URL(config.trustedWebOrigin) : null
  if (!origin || origin.protocol !== 'https:' || origin.origin !== config.trustedWebOrigin
    || origin.username || origin.password || !origin.hostname.endsWith('.vercel.app')) problems.push('canonical origin')
  if (env.VERCEL_PROJECT_PRODUCTION_URL && origin?.hostname !== env.VERCEL_PROJECT_PRODUCTION_URL) problems.push('production hostname')
  if (env.VERCEL_ENV !== 'production') problems.push('deployment environment')
  const supabase = config.public.supabase
  if (supabase.url !== `https://${ref}.supabase.co` || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(supabase.key)) problems.push('target Supabase identity')
  if (forbiddenKeys.some(key => env[key])) problems.push('forbidden credential variables')
  if (config.cspReportOnly) problems.push('CSP enforcement')
  const writer = URL.canParse(config.clinicalWriterUrl) ? new URL(config.clinicalWriterUrl) : null
  if (!writer || !writerConnectionAllowed(writer) || writer.username !== `dentassist_m2_${target}.${ref}`
    || writer.pathname !== '/postgres' || [...writer.searchParams.keys()].some(key => key !== 'sslmode')) problems.push('target writer connection')
  try {
    if (!new X509Certificate(config.clinicalWriterCa).ca) problems.push('writer CA')
  }
  catch {
    problems.push('writer CA')
  }
  const modes = [config.aiProviderMode, config.insuranceProviderMode, config.knowledgeProviderMode]
  if (modes.some(mode => !['mock', 'openai'].includes(mode))) problems.push('AI providers')
  const aws = [config.awsRegion, config.awsS3Bucket, config.awsS3Prefix, config.awsRoleArn, config.awsOidcAudience]
  if (demo) {
    // Cloudflare test keys have a different prefix than live site keys.
    if (!/^0x[A-Za-z0-9_-]{15,}$/.test(config.public.turnstileSiteKey)) problems.push('Turnstile site key')
    if (modes.some(mode => mode !== 'mock') || config.openaiApiKey || !config.inferenceDisabled
      || aws.some(Boolean) || config.storageProviderMode !== 'mock') problems.push('demo provider isolation')
    if (config.demoLiveInference && !config.demoOpenaiApiKey) problems.push('public live credential')
  }
  else {
    if (config.demoLiveInference || config.demoOpenaiApiKey) problems.push('staff public credential isolation')
    if (config.public.turnstileSiteKey) problems.push('staff Turnstile isolation')
    if (config.storageProviderMode === 's3') {
      if (!/^[a-z]{2}-[a-z]+-[0-9]$/.test(config.awsRegion) || !/^[a-z0-9-]{3,63}$/.test(config.awsS3Bucket)
        || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(config.awsS3Prefix)
        || !/^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]+$/.test(config.awsRoleArn)
        || !/^https:\/\/vercel\.com\/[a-z0-9-]+$/.test(config.awsOidcAudience)) problems.push('staff S3 federation')
    }
    else if (config.storageProviderMode !== 'mock' || aws.some(Boolean)) problems.push('staff storage isolation')
    if (modes.includes('openai')) {
      if (!config.openaiApiKey || ((modes[0] === 'openai' || modes[1] === 'openai') && !config.openaiClinicalModel)
        || (modes[2] === 'openai' && (!config.openaiKnowledgeModel || config.openaiEmbeddingModel !== 'text-embedding-3-small'))) problems.push('staff OpenAI configuration')
    }
    else if (config.openaiApiKey || !config.inferenceDisabled) problems.push('staff mock configuration')
  }
  if (problems.length) throw new Error('Hosted configuration rejected: ' + problems.join(', '))
}

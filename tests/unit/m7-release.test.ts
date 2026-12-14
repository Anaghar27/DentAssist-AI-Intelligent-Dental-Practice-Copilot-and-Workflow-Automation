import { rootCertificates } from 'node:tls'
import { expect, it } from 'vitest'
import { deploymentRefs, deploymentVersions } from '../../shared/deployment-targets'
import { checkHostedHistory } from '../../scripts/verify-release'
import { inlineHashes } from '../../server/utils/csp'
import { validateHostedConfig, type HostedConfig } from '../../server/utils/hosted-config'
import { staffStoragePlan } from '../../scripts/plan-staff-storage.mjs'

function demoConfig(): HostedConfig {
  const ref = deploymentRefs.demo
  return {
    trustedWebOrigin: 'https://demo-fixture.vercel.app',
    clinicalWriterUrl: `postgresql://dentassist_m2_demo.${ref}:local-placeholder@aws-0-us-east-2.pooler.supabase.com:6543/postgres?sslmode=verify-full`,
    clinicalWriterCa: rootCertificates[0]!,
    cspReportOnly: false,
    inferenceDisabled: true,
    storageProviderMode: 'mock',
    aiProviderMode: 'mock',
    insuranceProviderMode: 'mock',
    knowledgeProviderMode: 'mock',
    openaiApiKey: '',
    openaiClinicalModel: '',
    openaiKnowledgeModel: '',
    openaiEmbeddingModel: '',
    awsRegion: '',
    awsS3Bucket: '',
    awsS3Prefix: '',
    awsRoleArn: '',
    awsOidcAudience: '',
    public: {
      demoEnabled: true, turnstileSiteKey: '0xsyntheticfixture1234567890',
      supabase: { url: `https://${ref}.supabase.co`, key: 'sb_publishable_synthetic-fixture' },
    },
  }
}

it('accepts distinct histories and rejects synchronization, drift and target mismatches', () => {
  checkHostedHistory('staff', deploymentRefs.staff, deploymentVersions.staff)
  checkHostedHistory('demo', deploymentRefs.demo, deploymentVersions.demo)
  expect(() => checkHostedHistory('staff', deploymentRefs.staff, deploymentVersions.demo)).toThrow('history')
  expect(() => checkHostedHistory('demo', deploymentRefs.demo, deploymentVersions.staff)).toThrow('history')
  expect(() => checkHostedHistory('demo', deploymentRefs.staff, deploymentVersions.demo)).toThrow('history')
})

it('validates production demo mode without exposing supplied values in errors', () => {
  const env = { VERCEL_ENV: 'production' }
  const config = demoConfig()
  validateHostedConfig(config, env)
  expect(() => validateHostedConfig({ ...config, openaiApiKey: 'private-value' }, env)).toThrow('demo provider isolation')
  const invalid = { ...config, clinicalWriterUrl: config.clinicalWriterUrl + '&sslrootcert=/tmp/override' }
  expect(() => validateHostedConfig(invalid, env)).toThrow('target writer connection')
  expect(() => validateHostedConfig(config, { ...env, AWS_PROFILE: 'forbidden' })).toThrow('forbidden credential variables')
  expect(() => validateHostedConfig(config, { VERCEL_ENV: 'preview' })).toThrow('deployment environment')
  expect(() => validateHostedConfig({ ...config, cspReportOnly: true }, env)).toThrow('CSP enforcement')
})

it('hashes only inline scripts in the supplied generated HTML slots', () => {
  const scripts = inlineHashes(['<script>bootstrap()</script><script src="/app.js"></script>'], 'script')
  expect(scripts).toHaveLength(1)
  expect(scripts).not.toEqual(inlineHashes(['<script>different()</script>'], 'script'))
  expect(inlineHashes(['<style>.a{color:red}</style>'], 'style')).toHaveLength(1)
})

it('builds a scoped staff-only OIDC trust and exact-origin conditional S3 policy offline', () => {
  const plan = staffStoragePlan({ team: 'dentassist-ai', bucket: 'dentassist-fixture', prefix: 'staff/synthetic',
    origin: 'https://staff-fixture.vercel.app', account: '000000000000', region: 'us-east-2' })
  expect(plan.trust.Statement[0]!.Condition.StringEquals).toEqual({
    'oidc.vercel.com/dentassist-ai:aud': 'https://vercel.com/dentassist-ai',
    'oidc.vercel.com/dentassist-ai:sub': 'owner:dentassist-ai:project:dentassist-staff:environment:production',
  })
  expect(plan.runtime.Statement[1]!.Action).not.toContain('s3:DeleteObject')
  expect(plan.configuration.cors[0]?.AllowedOrigins).toEqual(['https://staff-fixture.vercel.app'])
})

it('allows only the dedicated public key in the public runtime and denies all AWS settings', () => {
  const config = demoConfig()
  const env = { VERCEL_ENV: 'production' }
  expect(() => validateHostedConfig({ ...config, demoLiveInference: true }, env)).toThrow('public live credential')
  validateHostedConfig({ ...config, demoLiveInference: true, demoOpenaiApiKey: 'synthetic-test' }, env)
  expect(() => validateHostedConfig({ ...config, demoOpenaiApiKey: 'synthetic-test', awsRegion: 'us-east-2' }, env)).toThrow('demo provider isolation')
  expect(() => validateHostedConfig(config, { ...env, AWS_ACCESS_KEY_ID: 'synthetic-test' })).toThrow('forbidden credential variables')
})

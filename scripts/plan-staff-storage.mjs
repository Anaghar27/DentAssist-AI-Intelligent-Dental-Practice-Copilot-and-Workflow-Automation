import { pathToFileURL } from 'node:url'

export function staffStoragePlan({ team, bucket, prefix, origin, account, region }) {
  const dns = /^[a-z0-9-]{3,63}$/
  const site = URL.canParse(origin) ? new URL(origin) : null
  if (!dns.test(team) || !dns.test(bucket) || !/^\d{12}$/.test(account)
    || !/^[a-z]{2}-[a-z]+-\d+$/.test(region)
    || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(prefix)
    || site?.protocol !== 'https:' || site.origin !== origin || !site.hostname.endsWith('.vercel.app')) {
    throw new Error('Enter the exact approved staff team, bucket, prefix, protected origin, account and region.')
  }
  const bucketArn = `arn:aws:s3:::${bucket}`
  const objects = `${bucketArn}/${prefix}/*`
  const issuer = `oidc.vercel.com/${team}`
  const audience = `https://vercel.com/${team}`
  const subject = `owner:${team}:project:dentassist-staff:environment:production`
  const caller = `arn:aws:iam::${account}:oidc-provider/${issuer}`
  const policy = Statement => ({ Version: '2012-10-17', Statement })
  return {
    oidc: { issuer: `https://${issuer}`, audience, subject },
    trust: policy([{
      Effect: 'Allow', Principal: { Federated: caller }, Action: 'sts:AssumeRoleWithWebIdentity',
      Condition: { StringEquals: { [`${issuer}:aud`]: audience, [`${issuer}:sub`]: subject } },
    }]),
    runtime: policy([
      { Effect: 'Allow', Action: 's3:GetBucketVersioning', Resource: bucketArn },
      { Effect: 'Allow', Action: ['s3:GetObject', 's3:GetObjectVersion', 's3:PutObject'], Resource: objects },
    ]),
    bucketPolicy: policy([
      { Sid: 'DenyInsecureTransport', Effect: 'Deny', Principal: '*', Action: 's3:*', Resource: [bucketArn, `${bucketArn}/*`], Condition: { Bool: { 'aws:SecureTransport': 'false' } } },
      { Sid: 'RequireConditionalWrite', Effect: 'Deny', Principal: '*', Action: 's3:PutObject', Resource: objects, Condition: { StringNotEquals: { 's3:if-none-match': '*' } } },
      { Sid: 'RequireSseS3', Effect: 'Deny', Principal: '*', Action: 's3:PutObject', Resource: objects, Condition: { StringNotEquals: { 's3:x-amz-server-side-encryption': 'AES256' } } },
    ]),
    configuration: {
      region, versioning: 'Enabled', objectOwnership: 'BucketOwnerEnforced', defaultEncryption: 'AES256',
      publicAccessBlock: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true },
      cors: [{ AllowedOrigins: [origin], AllowedMethods: ['PUT', 'GET'],
        AllowedHeaders: ['content-type', 'if-none-match', 'x-amz-checksum-sha256', 'x-amz-server-side-encryption'], MaxAgeSeconds: 300 }],
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [team, bucket, prefix, origin, account, region] = process.argv.slice(2)
  if (process.argv.length !== 8) throw new Error('Usage: plan-staff-storage.mjs <team> <bucket> <prefix> <staff-origin> <account-id> <region>')
  console.log(JSON.stringify(staffStoragePlan({ team, bucket, prefix, origin, account, region }), null, 2))
}

export const deploymentRefs = {
  staff: 'ybddfmgmdnmevjmipdeb',
  demo: 'pstxxvaztnxnjcqskpii',
} as const

const foundationVersions = Array.from({ length: 13 }, (_, index) => `2026121200${String(index + 1).padStart(2, '0')}00`)

export const deploymentVersions = {
  staff: foundationVersions,
  demo: [...foundationVersions, '20261214000100', '20261214000200'],
} as const

export type DeploymentTarget = keyof typeof deploymentRefs

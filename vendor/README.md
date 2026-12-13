# Node pre-gyp tar 8 backport

`mapbox-node-pre-gyp-2.0.3-dentassist.1.tgz` is the npm registry release of
`@mapbox/node-pre-gyp@2.0.3` with the adjacent patch applied. The archive retains the upstream
BSD-3-Clause license and runtime files. The patch changes the tar call sites to the tar 8
promise and Web Stream contracts and raises the package's Node floor to 22. DentAssist uses
Node 24.24.0. The root references this local package and the NFT-scoped override resolves to
the same copy. npm verifies the packed archive integrity from the lockfile at install time.

To reproduce the archive without executing dependency lifecycle scripts, download the pinned
registry package into a temporary directory and verify it with the repository script:

```sh
audited_dir="$(mktemp -d)"
npm pack @mapbox/node-pre-gyp@2.0.3 --ignore-scripts --pack-destination "$audited_dir"
node scripts/verify-node-pre-gyp-backport.mjs "$audited_dir/mapbox-node-pre-gyp-2.0.3.tgz"
```

The verification requires the upstream SHA-512, applies the checked-in patch and compares the
repacked SHA-512 with the vendored file. It requires Node, npm, tar and patch. A unit test
exercises the patched dependency through local file install, HTTP streaming and a mocked
authenticated S3 response. The Nuxt production and Vercel builds exercise NFT's tracing path.

Remove the root local dependency, scoped override, patch and archive once a published,
compatible NFT dependency chain installs a patched tar release. Rerun both npm audits,
the package tests and both builds before accepting that change.

# lyfos-kdf

Native Argon2id (and PBKDF2-SHA256) for the Lyfos mobile app. The function signature matches
`deriveArgon2idKey` in `src/lib/crypto.ts`. It has no UI and no new npm dependencies.

## Why

The pure-JS Argon2id (@noble/hashes) on Hermes takes about 100 s at the web parameters
(64 MiB, t=3) and about 9 s at the old weakened mobile parameters (8 MiB, t=2).
Native code takes 82 ms and 6 ms. Mobile can now use the same strength as the web.

## Sources (pinned)

- iOS: vendored **P-H-C/phc-winner-argon2**, tag `20190702`, commit
  `62358ba2123abd17fccf2a108a301d4b52c01a7c`, reference (portable) build, `ARGON2_NO_THREADS`.
  License: CC0 / Apache-2.0 (`ios/argon2/LICENSE`).
  PBKDF2 uses Apple CommonCrypto (`CCKeyDerivationPBKDF`).
- Android: `com.lambdapioneer.argon2kt:argon2kt:1.6.0` from Maven Central (wraps the same
  phc reference code). Not yet tested on a device.

SHA-256 of the vendored files (`ios/argon2/`):

```
df20cb726a2fe6bccc736b81ea0d86219766a0d17f1794c19e048a34830ca1cc  include/argon2.h
72a93deebc5fd76bec0c6d300a2d92b500fb354b26babbddbc6d8b88681e663d  src/argon2.c
8ac91f1f57d94235f8de0069b7809be1deb365c3b37adb8e30423cd364aff09a  src/blake2/blake2-impl.h
3c2de197dd23179f78c57deac7b73a6049778bf651c5db57e508b2cfce5e7559  src/blake2/blake2.h
52519ccbc1e48f489ff444091f630d05dadcc8f1ee61c5b7361e3a9618299c9a  src/blake2/blake2b.c
bcfdcf785218cf897f05b144e80b659e611188fee3887d533bdcb7a6aa4c336b  src/blake2/blamka-round-ref.h
0f53eb2370f8971f04fcf043b8083bf81d1530c48b2ead71c0b6c4e22a01aeec  src/core.c
c9665623cb3d306f63b6a3effd87bcfab971c28253c77e111445e42c1523235e  src/core.h
e20124ec0f780f88527e79cf00825e839624ed1f469c7e231596bf070f8c7b14  src/encoding.c
42f283d12ec445cfb423ac2f1f5a5d1a7f152ce2b9363f6ec3e1d5b61cd4ee6d  src/encoding.h
4ec47b080c22f4ee416b9dbcfae70ee6007fcfba427f870d7b84395846fa1bc7  src/ref.c
9eab7f9ff356862a00a3075478dd0059344953ed79daab8b29185be2010efe78  src/thread.h
```

Check them with: `cd ios/argon2 && find . -name '*.[ch]' | sort | xargs shasum -a 256`

## Behaviour

- `nativeArgon2id(password, salt, {m,t,p,dkLen})` returns `Uint8Array`, or `null` when the
  module is not linked (Expo Go, web). Runs on a background queue; JS stays responsive.
- `deriveArgon2idKey` tries native first. If native is missing **or throws**, it falls back to
  noble with **the same `params` argument**. On unlock, that argument is
  `toNobleParams(envelope.kdf.params)`, so the fallback never uses `ARGON2_PARAMS_MOBILE`.
- `ARGON2_PARAMS_MOBILE` (used only for *new* vaults) equals `ARGON2_PARAMS` (64 MiB / t=3)
  when native is present. Old 8 MiB vaults still unlock because their envelope carries their params.

## Verification (iPhone 17 Pro simulator, debug build, 2026-12-14)

| Check | Result |
|---|---|
| phc KAT argon2id v19, "password"/"somesalt", t=2, m=256, p=1 | native PASS, JS PASS |
| phc KAT same, m=65536 (`09316115…13cf7`) | native PASS (53 ms) |
| native vs JS, 8 MiB / t=2 | byte-identical · 6 ms vs 8.5 s |
| native vs JS, 64 MiB / t=3 | byte-identical · 82 ms vs 103.6 s |
| Create vault (2× Argon2id, 64 MiB / t=3) | 165 ms (was 17.8 s at 8 MiB) |
| Unlock old 8 MiB vault | 12 ms |
| Unlock new 64 MiB vault | 90 ms |

RFC 9106 §5.3 vector: not run. It needs a secret key and associated data, and neither the app
nor `argon2id_hash_raw` uses them. The phc KATs come from the same authors' reference test
suite (`src/test.c`) and cover the password+salt path the app uses.

The self-tests live in `src/lib/crypto.ts` (dev only). The KATs run at every dev boot. The slow
JS comparisons run only with `FULL_KDF_SELFTEST = true`.

## Rebuild

Native code: `npx expo prebuild` → `cd ios && pod install` → build. Metro reload alone is not enough.

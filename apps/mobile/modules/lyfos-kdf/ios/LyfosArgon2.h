// Thin C entry point so Swift doesn't need the whole Argon2 header surface.
#pragma once
#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

/// Argon2id raw hash. Returns 0 on success, an ARGON2_* error code otherwise.
int lyfos_argon2id(uint32_t t_cost, uint32_t m_cost_kib, uint32_t parallelism,
                   const void *pwd, size_t pwdlen,
                   const void *salt, size_t saltlen,
                   void *out, size_t outlen);

const char *lyfos_argon2_error(int code);

#ifdef __cplusplus
}
#endif

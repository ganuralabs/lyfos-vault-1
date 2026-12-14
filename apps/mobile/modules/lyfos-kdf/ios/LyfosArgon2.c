#include "LyfosArgon2.h"
#include "argon2.h"

int lyfos_argon2id(uint32_t t_cost, uint32_t m_cost_kib, uint32_t parallelism,
                   const void *pwd, size_t pwdlen,
                   const void *salt, size_t saltlen,
                   void *out, size_t outlen) {
  return argon2id_hash_raw(t_cost, m_cost_kib, parallelism, pwd, pwdlen, salt, saltlen, out, outlen);
}

const char *lyfos_argon2_error(int code) { return argon2_error_message(code); }

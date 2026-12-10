
const ALGORITHM = "PBKDF2-SHA256";
const ITERATIONS = 600_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex) {
  return Uint8Array.from(
    hex.match(/.{2}/g).map(byte => parseInt(byte, 16))
  );
}

export function validatePassword(password) {
  if (typeof password !== "string") {
    return "Password is required.";
  }

  if (password.length < 8) {
    return "Password must contain at least 8 characters.";
  }

  if (password.length > 128) {
    return "Password must not exceed 128 characters.";
  }

  return null;
}

async function deriveHash(password, salt) {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: ITERATIONS
    },
    key,
    HASH_BITS
  );

  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const error = validatePassword(password);

  if (error) {
    throw new Error(error);
  }

  const salt = globalThis.crypto.getRandomValues(
    new Uint8Array(SALT_BYTES)
  );

  const hash = await deriveHash(password, salt);

  return {
    algorithm: ALGORITHM,
    iterations: ITERATIONS,
    salt: toHex(salt),
    hash: toHex(hash)
  };
}

export async function verifyPassword(password, record) {
  if (validatePassword(password)) {
    return false;
  }

  if (
    !record ||
    record.algorithm !== ALGORITHM ||
    record.iterations !== ITERATIONS ||
    typeof record.salt !== "string" ||
    typeof record.hash !== "string" ||
    !/^[a-f0-9]{32}$/i.test(record.salt) ||
    !/^[a-f0-9]{64}$/i.test(record.hash)
  ) {
    return false;
  }

  const salt = fromHex(record.salt);
  const expected = fromHex(record.hash);
  const actual = await deriveHash(password, salt);

  let difference = 0;

  for (let i = 0; i < expected.length; i++) {
    difference |= expected[i] ^ actual[i];
  }

  return difference === 0;
}

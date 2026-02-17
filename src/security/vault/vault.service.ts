/**
 * Vault Service for Fab Agent
 *
 * Provides secure encryption/decryption of secrets using XChaCha20-Poly1305.
 * Supports key derivation via PBKDF2, in-memory secret storage,
 * and boundary injection for safe secret passing to prompts.
 */

import 'reflect-metadata'
import { singleton, injectable } from 'tsyringe'
import { z } from 'zod'
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { pbkdf2 } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, utf8ToBytes, bytesToUtf8, randomBytes } from '@noble/ciphers/utils.js'

import { EncryptedData } from '../../core/interfaces/index.js'
import { SecurityError, ErrorCode, ValidationError } from '../../core/errors/index.js'

// =============================================================================
// Constants
// =============================================================================

const XCHACHA20_POLY1305_ALGORITHM = 'xchacha20-poly1305'
const XCHACHA20_NONCE_LENGTH = 24
const PBKDF2_ITERATIONS = 100_000
const SALT_LENGTH = 32
const KEY_LENGTH = 32
const SECRET_PLACEHOLDER_PATTERN = /\{\{SECRET:([^}]+)\}\}/g

// =============================================================================
// Zod Schemas
// =============================================================================

const EncryptInputSchema = z.object({
  plaintext: z.string().min(1, 'Plaintext cannot be empty'),
  keyId: z.string().optional()
})

const DecryptInputSchema = z.object({
  ciphertext: z.string().min(1, 'Ciphertext cannot be empty'),
  iv: z.string().min(1, 'IV/nonce cannot be empty'),
  algorithm: z.string(),
  keyId: z.string(),
  createdAt: z.date()
})

const StoreSecretInputSchema = z.object({
  name: z.string().min(1, 'Secret name cannot be empty').max(256, 'Secret name too long'),
  value: z.string().min(1, 'Secret value cannot be empty')
})

const SecretNameSchema = z.string().min(1, 'Secret name cannot be empty').max(256, 'Secret name too long')

const DeriveKeyInputSchema = z.object({
  masterPassword: z.string().min(8, 'Master password must be at least 8 characters'),
  salt: z.instanceof(Uint8Array).optional()
})

// =============================================================================
// Types
// =============================================================================

interface StoredSecret {
  encryptedData: EncryptedData
  storedAt: Date
}

// =============================================================================
// Vault Service
// =============================================================================

@singleton()
@injectable()
export class VaultService {
  private masterKey: Uint8Array | null = null
  private readonly secretStore: Map<string, StoredSecret> = new Map()
  private readonly defaultKeyId: string = 'master'

  /**
   * Check if the vault is locked (no master key set)
   */
  isLocked(): boolean {
    return this.masterKey === null
  }

  /**
   * Lock the vault by clearing the master key from memory
   */
  lock(): void {
    if (this.masterKey) {
      // Securely clear the key from memory
      this.masterKey.fill(0)
      this.masterKey = null
    }
  }

  /**
   * Set the master key for encryption/decryption operations
   */
  setMasterKey(key: Uint8Array): void {
    if (key.length !== KEY_LENGTH) {
      throw new ValidationError(`Master key must be ${KEY_LENGTH} bytes`, {
        code: ErrorCode.VALIDATION_INVALID_FORMAT,
        details: { expectedLength: KEY_LENGTH, actualLength: key.length }
      })
    }

    // Clear any existing key first
    if (this.masterKey) {
      this.masterKey.fill(0)
    }

    // Copy the key to prevent external mutation
    this.masterKey = new Uint8Array(key)
  }

  /**
   * Generate a cryptographically secure random salt
   */
  generateSalt(): Uint8Array {
    return randomBytes(SALT_LENGTH)
  }

  /**
   * Derive an encryption key from a master password using PBKDF2
   */
  deriveKey(masterPassword: string, salt?: Uint8Array): Uint8Array {
    const validated = DeriveKeyInputSchema.parse({ masterPassword, salt })

    const actualSalt = validated.salt ?? this.generateSalt()
    const passwordBytes = utf8ToBytes(validated.masterPassword)

    const derivedKey = pbkdf2(sha256, passwordBytes, actualSalt, {
      c: PBKDF2_ITERATIONS,
      dkLen: KEY_LENGTH
    })

    return derivedKey
  }

  /**
   * Encrypt plaintext using XChaCha20-Poly1305
   */
  async encrypt(plaintext: string, keyId?: string): Promise<EncryptedData> {
    const validated = EncryptInputSchema.parse({ plaintext, keyId })

    if (this.isLocked()) {
      throw new SecurityError('Vault is locked. Set master key before encryption.', {
        code: ErrorCode.SECURITY_UNAUTHORIZED
      })
    }

    const nonce = randomBytes(XCHACHA20_NONCE_LENGTH)
    const plaintextBytes = utf8ToBytes(validated.plaintext)

    const cipher = xchacha20poly1305(this.masterKey!, nonce)
    const ciphertextBytes = cipher.encrypt(plaintextBytes)

    const encryptedData: EncryptedData = {
      ciphertext: bytesToHex(ciphertextBytes),
      iv: bytesToHex(nonce),
      algorithm: XCHACHA20_POLY1305_ALGORITHM,
      keyId: validated.keyId ?? this.defaultKeyId,
      createdAt: new Date()
    }

    return encryptedData
  }

  /**
   * Decrypt encrypted data using XChaCha20-Poly1305
   */
  async decrypt(encryptedData: EncryptedData): Promise<string> {
    const validated = DecryptInputSchema.parse(encryptedData)

    if (this.isLocked()) {
      throw new SecurityError('Vault is locked. Set master key before decryption.', {
        code: ErrorCode.SECURITY_UNAUTHORIZED
      })
    }

    if (validated.algorithm !== XCHACHA20_POLY1305_ALGORITHM) {
      throw new SecurityError(`Unsupported encryption algorithm: ${validated.algorithm}`, {
        code: ErrorCode.SECURITY_ERROR,
        details: {
          supportedAlgorithms: [XCHACHA20_POLY1305_ALGORITHM],
          providedAlgorithm: validated.algorithm
        }
      })
    }

    try {
      const ciphertextBytes = hexToBytes(validated.ciphertext)
      const nonceBytes = hexToBytes(validated.iv)

      if (nonceBytes.length !== XCHACHA20_NONCE_LENGTH) {
        throw new SecurityError('Invalid nonce length', {
          code: ErrorCode.SECURITY_ERROR,
          details: {
            expectedLength: XCHACHA20_NONCE_LENGTH,
            actualLength: nonceBytes.length
          }
        })
      }

      const cipher = xchacha20poly1305(this.masterKey!, nonceBytes)
      const plaintextBytes = cipher.decrypt(ciphertextBytes)

      return bytesToUtf8(plaintextBytes)
    } catch (error) {
      if (error instanceof SecurityError) {
        throw error
      }

      throw new SecurityError('Decryption failed. Invalid ciphertext or authentication tag.', {
        code: ErrorCode.SECURITY_ERROR,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Store a secret in the encrypted key-value store
   */
  async storeSecret(name: string, value: string): Promise<void> {
    const validated = StoreSecretInputSchema.parse({ name, value })

    const encryptedData = await this.encrypt(validated.value)

    this.secretStore.set(validated.name, {
      encryptedData,
      storedAt: new Date()
    })
  }

  /**
   * Retrieve a secret from the encrypted key-value store
   */
  async getSecret(name: string): Promise<string | null> {
    const validatedName = SecretNameSchema.parse(name)

    const storedSecret = this.secretStore.get(validatedName)
    if (!storedSecret) {
      return null
    }

    return await this.decrypt(storedSecret.encryptedData)
  }

  /**
   * Delete a secret from the store
   */
  async deleteSecret(name: string): Promise<void> {
    const validatedName = SecretNameSchema.parse(name)

    this.secretStore.delete(validatedName)
  }

  /**
   * List all secret names (not values)
   */
  async listSecrets(): Promise<string[]> {
    return Array.from(this.secretStore.keys())
  }

  /**
   * Inject secrets into a template string
   * Replaces {{SECRET:name}} placeholders with actual secret values
   */
  async injectSecret(template: string, secretName: string): Promise<string> {
    const validatedName = SecretNameSchema.parse(secretName)

    const secretValue = await this.getSecret(validatedName)
    if (secretValue === null) {
      throw new SecurityError(`Secret '${validatedName}' not found`, {
        code: ErrorCode.SECURITY_ERROR,
        details: { secretName: validatedName }
      })
    }

    const placeholder = `{{SECRET:${validatedName}}}`
    return template.replace(placeholder, secretValue)
  }

  /**
   * Inject all secrets referenced in a template
   * Replaces all {{SECRET:name}} placeholders with actual secret values
   */
  async injectAllSecrets(template: string): Promise<string> {
    let result = template
    const matches = template.matchAll(SECRET_PLACEHOLDER_PATTERN)

    for (const match of matches) {
      const secretName = match[1]
      const secretValue = await this.getSecret(secretName)

      if (secretValue === null) {
        throw new SecurityError(`Secret '${secretName}' not found`, {
          code: ErrorCode.SECURITY_ERROR,
          details: { secretName }
        })
      }

      result = result.replace(match[0], secretValue)
    }

    return result
  }

  /**
   * Clear all stored secrets (does not affect master key)
   */
  async clearSecrets(): Promise<void> {
    this.secretStore.clear()
  }

  /**
   * Get the number of stored secrets
   */
  getSecretCount(): number {
    return this.secretStore.size
  }

  /**
   * Check if a secret exists
   */
  hasSecret(name: string): boolean {
    const validatedName = SecretNameSchema.parse(name)
    return this.secretStore.has(validatedName)
  }
}

// =============================================================================
// Export Types
// =============================================================================

export type { StoredSecret }

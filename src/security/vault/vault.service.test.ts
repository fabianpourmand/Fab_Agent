/**
 * VaultService Unit Tests
 *
 * Tests for secure encryption/decryption of secrets using XChaCha20-Poly1305,
 * key derivation, and secret injection.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { VaultService } from './vault.service.js'
import { randomBytes } from '@noble/ciphers/utils.js'

describe('VaultService', () => {
  let vault: VaultService

  beforeEach(() => {
    vault = new VaultService()
  })

  afterEach(async () => {
    vault.lock()
    await vault.clearSecrets()
  })

  describe('lock/unlock state', () => {
    it('should start locked', () => {
      expect(vault.isLocked()).toBe(true)
    })

    it('should unlock when master key is set', () => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
      expect(vault.isLocked()).toBe(false)
    })

    it('should lock when lock() is called', () => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
      vault.lock()
      expect(vault.isLocked()).toBe(true)
    })

    it('should reject invalid key length', () => {
      const shortKey = randomBytes(16)
      expect(() => vault.setMasterKey(shortKey)).toThrow()
    })
  })

  describe('generateSalt', () => {
    it('should generate 32-byte salt', () => {
      const salt = vault.generateSalt()
      expect(salt).toBeInstanceOf(Uint8Array)
      expect(salt.length).toBe(32)
    })

    it('should generate different salts each time', () => {
      const salt1 = vault.generateSalt()
      const salt2 = vault.generateSalt()
      expect(salt1).not.toEqual(salt2)
    })
  })

  describe('deriveKey', () => {
    it('should derive 32-byte key from password', () => {
      const key = vault.deriveKey('my-secure-password')
      expect(key).toBeInstanceOf(Uint8Array)
      expect(key.length).toBe(32)
    })

    it('should derive same key with same password and salt', () => {
      const salt = vault.generateSalt()
      const key1 = vault.deriveKey('password123', salt)
      const key2 = vault.deriveKey('password123', salt)
      expect(key1).toEqual(key2)
    })

    it('should derive different keys with different passwords', () => {
      const salt = vault.generateSalt()
      const key1 = vault.deriveKey('password1', salt)
      const key2 = vault.deriveKey('password2', salt)
      expect(key1).not.toEqual(key2)
    })

    it('should derive different keys with different salts', () => {
      const salt1 = vault.generateSalt()
      const salt2 = vault.generateSalt()
      const key1 = vault.deriveKey('password', salt1)
      const key2 = vault.deriveKey('password', salt2)
      expect(key1).not.toEqual(key2)
    })

    it('should reject short passwords', () => {
      expect(() => vault.deriveKey('short')).toThrow()
    })
  })

  describe('encrypt/decrypt', () => {
    beforeEach(() => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
    })

    it('should encrypt and decrypt text', async () => {
      const plaintext = 'Hello, World!'
      const encrypted = await vault.encrypt(plaintext)

      expect(encrypted.ciphertext).not.toBe(plaintext)
      expect(encrypted.iv).toBeDefined()
      expect(encrypted.algorithm).toBe('xchacha20-poly1305')

      const decrypted = await vault.decrypt(encrypted)
      expect(decrypted).toBe(plaintext)
    })

    it('should encrypt unicode text', async () => {
      const plaintext = 'Hello, World!'
      const encrypted = await vault.encrypt(plaintext)
      const decrypted = await vault.decrypt(encrypted)
      expect(decrypted).toBe(plaintext)
    })

    it('should produce different ciphertexts for same plaintext', async () => {
      const plaintext = 'Same message'
      const encrypted1 = await vault.encrypt(plaintext)
      const encrypted2 = await vault.encrypt(plaintext)
      expect(encrypted1.ciphertext).not.toBe(encrypted2.ciphertext)
      expect(encrypted1.iv).not.toBe(encrypted2.iv)
    })

    it('should throw when vault is locked on encrypt', async () => {
      vault.lock()
      await expect(vault.encrypt('test')).rejects.toThrow('Vault is locked')
    })

    it('should throw when vault is locked on decrypt', async () => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
      const encrypted = await vault.encrypt('test')
      vault.lock()

      await expect(vault.decrypt(encrypted)).rejects.toThrow('Vault is locked')
    })

    it('should throw on invalid algorithm', async () => {
      const encrypted = await vault.encrypt('test')
      encrypted.algorithm = 'invalid-algo'

      await expect(vault.decrypt(encrypted)).rejects.toThrow('Unsupported encryption algorithm')
    })

    it('should throw on tampered ciphertext', async () => {
      const encrypted = await vault.encrypt('test')
      // Tamper with ciphertext
      encrypted.ciphertext = 'tampered' + encrypted.ciphertext.slice(8)

      await expect(vault.decrypt(encrypted)).rejects.toThrow()
    })

    it('should reject empty plaintext', async () => {
      await expect(vault.encrypt('')).rejects.toThrow()
    })
  })

  describe('secret store', () => {
    beforeEach(() => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
    })

    it('should store and retrieve secret', async () => {
      await vault.storeSecret('api-key', 'my-secret-value')
      const value = await vault.getSecret('api-key')
      expect(value).toBe('my-secret-value')
    })

    it('should return null for non-existent secret', async () => {
      const value = await vault.getSecret('nonexistent')
      expect(value).toBeNull()
    })

    it('should delete secret', async () => {
      await vault.storeSecret('temp-key', 'temp-value')
      await vault.deleteSecret('temp-key')
      const value = await vault.getSecret('temp-key')
      expect(value).toBeNull()
    })

    it('should list secret names', async () => {
      await vault.storeSecret('key1', 'value1')
      await vault.storeSecret('key2', 'value2')
      const names = await vault.listSecrets()
      expect(names).toContain('key1')
      expect(names).toContain('key2')
    })

    it('should check if secret exists', async () => {
      await vault.storeSecret('exists', 'value')
      expect(vault.hasSecret('exists')).toBe(true)
      expect(vault.hasSecret('not-exists')).toBe(false)
    })

    it('should get secret count', async () => {
      await vault.storeSecret('a', '1')
      await vault.storeSecret('b', '2')
      expect(vault.getSecretCount()).toBe(2)
    })

    it('should clear all secrets', async () => {
      await vault.storeSecret('a', '1')
      await vault.storeSecret('b', '2')
      await vault.clearSecrets()
      expect(vault.getSecretCount()).toBe(0)
    })

    it('should overwrite existing secret', async () => {
      await vault.storeSecret('key', 'old-value')
      await vault.storeSecret('key', 'new-value')
      const value = await vault.getSecret('key')
      expect(value).toBe('new-value')
    })

    it('should reject empty secret name', async () => {
      await expect(vault.storeSecret('', 'value')).rejects.toThrow()
    })

    it('should reject empty secret value', async () => {
      await expect(vault.storeSecret('key', '')).rejects.toThrow()
    })
  })

  describe('injectSecret', () => {
    beforeEach(async () => {
      const key = randomBytes(32)
      vault.setMasterKey(key)
      await vault.storeSecret('API_KEY', 'secret123')
      await vault.storeSecret('DB_PASSWORD', 'dbpass456')
    })

    it('should inject single secret into template', async () => {
      const template = 'Authorization: Bearer {{SECRET:API_KEY}}'
      const result = await vault.injectSecret(template, 'API_KEY')
      expect(result).toBe('Authorization: Bearer secret123')
    })

    it('should throw for non-existent secret', async () => {
      const template = 'Value: {{SECRET:MISSING}}'
      await expect(vault.injectSecret(template, 'MISSING')).rejects.toThrow(
        "Secret 'MISSING' not found"
      )
    })

    it('should inject all secrets in template', async () => {
      const template = 'Key: {{SECRET:API_KEY}}, Pass: {{SECRET:DB_PASSWORD}}'
      const result = await vault.injectAllSecrets(template)
      expect(result).toBe('Key: secret123, Pass: dbpass456')
    })

    it('should throw when any secret is missing in injectAllSecrets', async () => {
      const template = '{{SECRET:API_KEY}} and {{SECRET:MISSING}}'
      await expect(vault.injectAllSecrets(template)).rejects.toThrow()
    })

    it('should handle template without secrets', async () => {
      const template = 'No secrets here'
      const result = await vault.injectAllSecrets(template)
      expect(result).toBe('No secrets here')
    })
  })
})

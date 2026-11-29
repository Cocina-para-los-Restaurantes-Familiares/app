import { verifySecret, hashSecret } from '../../../utils/crypto.js';
import { PasswordHasher } from '../domain/iam.repository.js';

export class ScryptPasswordHasher implements PasswordHasher {
  hash(secret: string): Promise<string> {
    return hashSecret(secret);
  }

  verify(secret: string, storedHash: string): Promise<boolean> {
    return verifySecret(secret, storedHash);
  }
}

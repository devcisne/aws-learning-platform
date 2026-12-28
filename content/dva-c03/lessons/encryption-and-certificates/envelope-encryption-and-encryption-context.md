## The problem envelope encryption solves

A KMS key never leaves AWS KMS, so encrypting data directly with it means sending the data to KMS. That does not suit large files or high volumes. **Envelope encryption** splits the job: you encrypt the data with a **data key** that you hold, and you encrypt that data key with a KMS key that stays in KMS.

You then store two things together: the encrypted data and the **encrypted data key**. The stored key is safe to keep beside the data because it is useless until KMS decrypts it, and decrypting it is subject to the key's permissions. You could wrap that key with another, and so on, but one key at the top, the **root key**, is not wrapped by a key you manage. It has to be protected another way. Here it is the KMS key, which KMS keeps in its hardware security modules and never lets out unencrypted.

The design has other advantages. Bulk data never travels to KMS. Changing which key protects the data can mean re-encrypting only the small data keys rather than the data. And it lets you combine fast symmetric encryption of data with other ways of protecting keys.

## Data keys

`GenerateDataKey` takes a symmetric encryption KMS key and returns two copies of a new data key:

- a **plaintext** copy, to use now;
- a copy **encrypted** under the KMS key, to store.

KMS does not keep, track or use your data keys. It cannot encrypt anything with them; your code or a library does. If you lose the encrypted copy, KMS cannot give the key back.

The cycle to remember is:

1. Call `GenerateDataKey`.
2. Encrypt the data locally with the plaintext key.
3. Remove the plaintext key from memory as soon as possible.
4. Store the encrypted data with the encrypted data key.
5. To read, send the encrypted data key to `Decrypt`, decrypt the data locally, and discard the plaintext key again.

`GenerateDataKeyWithoutPlaintext` returns **only** the encrypted copy. Use it when the component that creates the key should not see it, or will not use it yet: whoever needs it later calls `Decrypt`.

## A working shape

This sketch uses Python with `boto3` and the `cryptography` package. It creates a fresh data key on every call, so concurrent calls share no key or nonce.

```python
import base64, os
import boto3
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

kms = boto3.client("kms")
s3 = boto3.client("s3")

def save(bucket, key, data: bytes):
    context = {"objectKey": key}
    dk = kms.generate_data_key(
        KeyId="alias/reports", KeySpec="AES_256", EncryptionContext=context)
    nonce = os.urandom(12)
    body = AESGCM(dk["Plaintext"]).encrypt(nonce, data, None)
    del dk["Plaintext"]  # drops the reference; Python cannot wipe the bytes
    # One request, so ciphertext and wrapped key cannot get separated.
    s3.put_object(Bucket=bucket, Key=key, Body=body, Metadata={
        "wrapped-key": base64.b64encode(dk["CiphertextBlob"]).decode(),
        "nonce": base64.b64encode(nonce).decode()})

def load(bucket, key) -> bytes:
    obj = s3.get_object(Bucket=bucket, Key=key)
    meta = obj["Metadata"]
    plaintext_key = kms.decrypt(
        CiphertextBlob=base64.b64decode(meta["wrapped-key"]),
        EncryptionContext={"objectKey": key})["Plaintext"]
    return AESGCM(plaintext_key).decrypt(
        base64.b64decode(meta["nonce"]), obj["Body"].read(), None)
```

Nothing is written until encryption has succeeded, so a failure in KMS or in the cipher leaves no half-protected object behind. In production, prefer a tested library to hand-rolled code: the **AWS Encryption SDK** does client-side envelope encryption for you.

`Decrypt` is not told which KMS key to use here. For a symmetric key, KMS works that out from the ciphertext, which keeps working after you switch to a new key. So limit the role's `kms:Decrypt` permission to the key ARNs you expect, not to every key.

## Moving a data key to another KMS key

The `ReEncrypt` operation re-encrypts data that was encrypted under a KMS key, such as a stored data key, under a destination key. It needs access to both: `kms:ReEncryptFrom` on the source key and `kms:ReEncryptTo` on the destination key. A policy can also grant `kms:ReEncrypt*` on both.

## Encryption context

The **encryption context** is an optional set of key-value pairs that you pass with a cryptographic operation on a symmetric encryption KMS key, such as `{"objectKey": "2026/q3.csv"}`. KMS uses it as **additional authenticated data**: it is bound to the ciphertext but is not part of the secret. To decrypt, you must supply the **same** context, or the request fails. The match is exact and case-sensitive; only the order of the pairs may differ.

Three properties matter.

- **It is not secret.** It is not encrypted and appears in plain text in CloudTrail logs. Never put personal or secret data in it.
- **It protects integrity.** If the context is rebuilt from something about the data, such as its path, then moving or renaming the data changes the context and decryption fails. In the sketch above, copying the encrypted object to another key name makes `load` fail, which is what you want if location is part of the object's identity, and a surprise if it is not.
- **It helps audit.** A log entry shows which data a key was used for.

You may store the context, or part of it, next to the ciphertext so that you can rebuild it. Asymmetric and HMAC keys do not support it.

## Context as an authorization condition

Policies can require a context. This statement grants a role `Decrypt` only when the context names one application:

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111122223333:role/ExampleApp" },
  "Action": "kms:Decrypt",
  "Resource": "*",
  "Condition": {
    "StringEquals": { "kms:EncryptionContext:AppName": "ExampleApp" }
  }
}
```

An `Allow` only adds permission. It limits the role only if nothing else, such as an IAM policy or a grant, allows more, or if a matching `Deny` blocks other contexts.

The condition key has the form `kms:EncryptionContext:` followed by the context key. Several such lines must all match, and the request may carry extra pairs. Do not use the `ForAllValues` or `ForAnyValue` set operators with it: the key holds a single value, and an `Allow` with `ForAllValues` would also accept requests with no context at all. KMS refuses to save such a policy.

A second condition key, `kms:EncryptionContextKeys`, looks only at the context key names, not their values. It holds a list, so here the rule is the opposite: you **must** use a set operator. `ForAnyValue` requires at least one listed name. `ForAllValues` forbids unlisted names but also passes a request with no context at all.

The value in a `kms:EncryptionContext:` condition can use an IAM policy variable such as `${aws:username}`, so one statement can cover each caller's own data. In policy conditions, unlike in the `Decrypt` request itself, the condition key name ignores case, and the operator decides whether the value does.

## Request limits

Every `GenerateDataKey` and `Decrypt` is a KMS request, and KMS throttles requests above a per-second quota for your account and Region. A throttled call returns `ThrottlingException`. Respond with **backoff and retry**, which some AWS SDKs do for you. Most KMS quotas can be increased.

So one data key per tiny record in a busy stream is a design cost to notice. S3 addresses it for its own encryption with S3 Bucket Keys, covered in the S3 lesson.

## How the exam asks about this

The stem describes large or numerous items that must be encrypted with a KMS key, and asks how to do it or what to store.

- *Encrypt large files with a KMS key.* `GenerateDataKey`, encrypt locally, store the encrypted key with the data. Sending the whole file to `Encrypt` is the trap.
- *The service that prepares keys must never see plaintext.* `GenerateDataKeyWithoutPlaintext`.
- *What should be stored?* The encrypted data key. Never the plaintext one, not even "temporarily" in an environment variable or a table.
- *Decrypt fails although permissions look right.* A different or missing encryption context.
- *Restrict a role to one tenant's data under a shared key.* A `kms:EncryptionContext:` condition, with no broader permission alongside it. A separate key per tenant also works but adds keys to manage and pay for.
- *Keep a value confidential by putting it in the context.* Wrong: the context is logged in plain text.
- *`ThrottlingException` under load.* Exponential backoff, fewer KMS calls or a quota increase. Retrying immediately makes it worse.

## Recap

- Data key encrypts data; KMS key encrypts the data key.
- Store ciphertext and encrypted data key together; discard the plaintext key quickly.
- KMS never stores or uses data keys for you.
- The encryption context is logged, not secret, and must match on decrypt.
- Require it in policies with `kms:EncryptionContext:` conditions and no set operators.
- Back off on `ThrottlingException`.

## Sources

- [AWS KMS cryptography essentials](https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html)
- [Generate data keys](https://docs.aws.amazon.com/kms/latest/developerguide/data-keys.html)
- [Encryption context](https://docs.aws.amazon.com/kms/latest/developerguide/encrypt_context.html)
- [AWS KMS condition keys](https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html)
- [Rotate keys manually](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys-manually.html)
- [Throttling AWS KMS requests](https://docs.aws.amazon.com/kms/latest/developerguide/throttling.html)
- [Default key policy](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-default.html)
- [Allowing users in other accounts to use a KMS key](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-modifying-external-accounts.html)

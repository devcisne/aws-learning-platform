## Grants: permission you can hand out and take back

A **grant** is a third way to authorize use of a KMS key, evaluated together with key policies and IAM policies. A program creates it with `CreateGrant`, someone uses it, and it is deleted when the work is done. No policy document changes, which is why grants suit **temporary** permissions. AWS services that encrypt your data often work this way: they create a grant on behalf of a user, use it and retire it.

A grant has a small, fixed shape:

- exactly **one KMS key**, which may be in another account;
- exactly **one grantee**, an IAM principal or an AWS service principal, never a group or an organization;
- a list of allowed **operations**, such as `Decrypt` or `GenerateDataKey`;
- optional **constraints** and an optional **retiring principal**.

A grant can only **allow**. It cannot deny. It also cannot allow management operations such as scheduling key deletion; its operations are the cryptographic ones plus `CreateGrant`, `DescribeKey`, `GetPublicKey` and `RetireGrant`.

Be careful with `kms:CreateGrant`. A principal who gets it from a policy can grant operations it cannot perform itself, to other principals, including in other accounts. Treat it like permission to edit the key policy, and limit it with conditions. For example, `kms:GrantIsForAWSResource` allows the grant request only when an integrated AWS service makes it for the user. A principal who received `CreateGrant` **from a grant** is different: it can only pass on a subset of what it was given, with constraints at least as strict.

## Constraints

Constraints narrow when a grant applies. The Python below and in the next section is a sketch that assumes a KMS client and the variables it names.

- **Encryption context**: `EncryptionContextEquals` requires exactly the listed pairs; `EncryptionContextSubset` requires those pairs and permits others. Both are case-sensitive and only work with symmetric encryption keys.
- **SourceArn**: limits use to requests made on behalf of one AWS resource. It is required when the grantee is a service principal. It is evaluated **only** when an AWS service makes the request, so adding it to a role's grant does not block the role's direct calls.

```python
grant = kms.create_grant(
    KeyId=key_arn,
    GranteePrincipal=worker_role_arn,
    RetiringPrincipal=orchestrator_role_arn,
    Operations=["Decrypt"],
    Constraints={"EncryptionContextSubset": {"jobId": job_id}},
    Name=f"job-{job_id}")
```

The `Name` makes retries safe. If a request is repeated with the same name and the same other properties, KMS treats it as a retry and does not create a second grant. Without a name, a retried call can leave duplicates behind.

## Eventual consistency and grant tokens

A new grant may take a short while to be known everywhere in KMS, usually seconds but sometimes minutes. A grantee that acts immediately can get `AccessDeniedException`.

`CreateGrant` returns a **grant token**, a nonsecret string that represents the grant. Pass it along with the request and the permission applies at once:

```python
kms.decrypt(CiphertextBlob=blob,
            EncryptionContext={"jobId": job_id},
            GrantTokens=[grant["GrantToken"]])
```

Only `CreateGrant` returns the token. Listing grants shows the grant ID, not the token. Once the grant has propagated, the token is unnecessary.

The same delay applies to removal: after a grant is deleted, the grantee might still be able to use it briefly.

## Retiring and revoking

Both delete the grant. They differ in who is allowed to do it.

- **Retire**: done by someone the grant allows, namely the retiring principal, the grantee if the grant includes `RetireGrant`, or the account that created it. It is the normal "I am finished" action.
- **Revoke**: done by a principal with `kms:RevokeGrant` through key or IAM policy, typically a key administrator who wants to cut access off.

So a job that cleans up after itself retires its grant, and it should do so in a `finally` block or an equivalent step that runs when the job fails. A grant that nobody retires stays in force.

## Rotation

**Rotating** a KMS key creates new key material inside the same key. The key ID, ARN, policies and aliases stay the same. New encryption uses the new material. KMS keeps the old material and picks the right one automatically when it decrypts old ciphertext, so applications need **no code changes** and old data stays readable.

What rotation does **not** do is just as testable: it does not re-encrypt existing data, does not rotate data keys that were generated earlier, and does not help if a data key has been compromised.

| Method | Works on | Triggered by |
| --- | --- | --- |
| Automatic | Symmetric encryption keys, KMS-generated material | Schedule |
| On-demand | Symmetric encryption keys, also imported material | You |
| Manual | Any key | You, by replacing the key |

Neither automatic nor on-demand rotation works in a custom key store.

**Automatic rotation** is off by default for customer managed keys. When you enable it, the default period is 365 days and you can choose from 90 to 2560.

```bash
aws kms enable-key-rotation --key-id "$KEY_ID" --rotation-period-in-days 180
```

**On-demand rotation** (`RotateKeyOnDemand`) happens immediately, does not move the automatic schedule, and is limited to 25 times per key. It fits unplanned events.

AWS managed keys rotate every year and you cannot change that. AWS owned keys rotate however the owning service decides.

**Manual rotation** means creating a new KMS key and switching to it. It is the only choice for asymmetric keys, HMAC keys and keys in custom key stores. Refer to the key by an **alias** and move it with `UpdateAlias`, so the code does not change. Keep the old key enabled, because data encrypted with it still needs it. For a symmetric key, call `Decrypt` without a `KeyId` and KMS finds the right key; asymmetric and HMAC operations need the correct key specified, so you must track which one was used.

## Multi-Region keys

A **multi-Region key** is a primary key with replicas in other Regions; their key IDs start with `mrk-`. Related keys are interoperable: any of them can decrypt what another encrypted. Rotation is a shared property. You turn automatic rotation on, or start an on-demand rotation, on the **primary** only, and KMS carries the new material to the replicas. (With imported material, you must first import it into each key yourself.)

Amazon S3 is an exception to plan around: it treats a multi-Region key like a single-Region key and does not use its multi-Region features.

## Disabling and deleting

Deleting a KMS key destroys its key material and is **irreversible**. Data encrypted under it can no longer be decrypted. That is why deletion is never immediate: you **schedule** it, with a waiting period of 7 to 30 days (30 by default). While it is pending, the key cannot be used and is not rotated, and you can cancel. You can set a CloudWatch alarm to catch attempts to use it.

If you are not certain, **disable** the key. It stops working for new requests and can be enabled again. Only customer managed keys can be scheduled for deletion.

Two cases behave differently. Deleting only the **imported key material** of a key is reversible: import the same material again. And deleting an asymmetric key does not reach copies of its downloaded **public key**, which can go on encrypting data that nobody will be able to decrypt.

Scheduling deletion might not immediately affect data keys that the key encrypted. A resource that already holds a data key in use can carry on until that key has to be decrypted again, so quiet systems are no proof that a key is unused.

## How the exam asks about this

Look for "temporary", "without modifying the key policy", "immediately", "every year", "without code changes" and "may need to recover".

- *Give a role short-lived use of a key.* A grant, not a key policy edit.
- *Access denied right after creating a grant.* Pass the grant token, or retry with backoff. Creating the grant again does not speed it up.
- *Least overhead for yearly or periodic rotation.* Enable automatic rotation. A new key plus an alias update is for keys that cannot rotate automatically.
- *After rotation, must old data be re-encrypted?* No.
- *Rotation to fix a leaked data key.* It does not; the data has to be encrypted again with a new data key.
- *Stop use now but keep the option to read the data later.* Disable, do not delete.
- *Trap: rotate an AWS managed key on your own schedule.* Not possible.

## Recap

- A grant allows one grantee some operations on one key, without policy edits.
- Use the grant token for immediate use; retire when done; revoke to cut off.
- Rotation changes material, not identity, and re-encrypts nothing.
- Asymmetric and HMAC keys need manual rotation with aliases.
- Deletion is scheduled and irreversible; disabling is reversible.

## Sources

- [Grants in AWS KMS](https://docs.aws.amazon.com/kms/latest/developerguide/grants.html)
- [Creating grants](https://docs.aws.amazon.com/kms/latest/developerguide/create-grant-overview.html)
- [Using a grant token](https://docs.aws.amazon.com/kms/latest/developerguide/using-grant-token.html)
- [Retiring and revoking grants](https://docs.aws.amazon.com/kms/latest/developerguide/grant-delete.html)
- [AWS KMS condition keys](https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html)
- [Rotate AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [Enable automatic key rotation](https://docs.aws.amazon.com/kms/latest/developerguide/rotating-keys-enable.html)
- [Perform on-demand key rotation](https://docs.aws.amazon.com/kms/latest/developerguide/rotating-keys-on-demand.html)
- [Rotate keys manually](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys-manually.html)
- [Delete an AWS KMS key](https://docs.aws.amazon.com/kms/latest/developerguide/deleting-keys.html)
- [AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html)
- [Specifying SSE-KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/specifying-kms-encryption.html)

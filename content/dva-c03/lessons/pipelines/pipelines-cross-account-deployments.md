## Why a pipeline crosses accounts

Teams often keep the pipeline in one account and the environments it deploys to in others. The pipeline account holds the pipeline, its service role, the artifact bucket and the encryption key. The target account holds the deployment resources, for example a CodeDeploy application and the instances it updates.

Two problems have to be solved, and every cross-account question is about one of them:

1. **Acting in the other account.** The pipeline needs permission to use resources it does not own.
2. **Reading the artifacts.** Whatever runs in the other account must fetch the build output from the pipeline account's bucket and decrypt it.

In this lesson, account A (`111122223333`) owns the pipeline and account B (`444455556666`) owns the resources. How IAM evaluates cross-account requests in general is covered in the IAM topic.

## The key: why the default does not work

Pipelines created in the console encrypt artifacts with SSE-KMS using the **AWS managed key** for S3 (`aws/s3`). You cannot change that key, so you cannot let another account use it. A cross-account pipeline therefore needs a **customer managed KMS key**.

The key must be:

- in the **same Region** as the pipeline;
- **symmetric**, the only kind CodePipeline supports;
- usable, through its key policy, by the pipeline service role and by account B.

Then set it on the pipeline's artifact store:

```json
"artifactStore": {
  "type": "S3",
  "location": "my-artifact-bucket",
  "encryptionKey": {
    "type": "KMS",
    "id": "arn:aws:kms:us-east-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
  }
}
```

Identify it by its **full key ARN**. A cross-account action uses a role from the other account, and that changes how short forms are read: an alias is recognized only in the account that created the key, and a bare key ID points to a key in the role's account, not yours.

The bucket can also enforce how artifacts arrive. A bucket policy can **deny** `s3:PutObject` requests that do not ask for SSE-KMS, and deny requests to the objects that do not use TLS (`aws:SecureTransport` is `false`).

## The permissions, side by side

| Where | What it needs |
| --- | --- |
| A: KMS key policy | Allow the pipeline service role and account B to use the key |
| A: artifact bucket policy | Allow account B to get and put artifacts |
| A: pipeline service role | `sts:AssumeRole` on the role in B |
| B: cross-account role | Trust A's service role; allow the deploy actions, S3 and the key |
| B: whatever downloads the artifact | S3 read on the bucket and use of the key |

### The role in account B

Account B creates a role that the pipeline assumes. Its **trust policy** should name the pipeline's service role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::111122223333:role/service-role/MyPipelineServiceRole"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Trusting account A as a whole (its root) opens the role to the whole account, so narrow it to the service role. The role's **permissions policy** allows the deployment calls (for CodeDeploy, actions such as `codedeploy:CreateDeployment`), reading and writing the artifact objects, and using the key. S3 needs `kms:Decrypt` to download an object encrypted with a KMS key, and `kms:GenerateDataKey` to upload one.

On the other side, account A adds an identity-based policy to the pipeline service role that allows `sts:AssumeRole` on that role. Both halves are required: a trust policy alone grants nothing to the caller.

### The bucket

Account A's bucket policy lets account B reach the artifacts:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::444455556666:role/PipelineDeployRole"
      },
      "Action": ["s3:GetObject*", "s3:PutObject"],
      "Resource": "arn:aws:s3:::my-artifact-bucket/*"
    }
  ]
}
```

Any other principal in B that reads the artifacts, such as the instance role described next, needs to be allowed too.

### The machines that fetch the artifact

This is the part people forget. In a CodeDeploy deployment to EC2, the **instances** download the application from the artifact bucket. So their instance role in account B needs S3 read access to the bucket (the AWS walkthrough grants `s3:Get*` on the objects and `s3:ListBucket` on the bucket) and permission to use account A's key, referring to the key by its ARN with account A's ID. A pipeline that assumes the role correctly but fails when the instances try to download or decrypt the revision points here.

## Telling the action to use the role

The action in the pipeline carries the `roleArn` of the role in B:

```json
{
  "name": "DeployToProduction",
  "actionTypeId": {
    "category": "Deploy",
    "owner": "AWS",
    "provider": "CodeDeploy",
    "version": "1"
  },
  "inputArtifacts": [{ "name": "BuildOutput" }],
  "configuration": {
    "ApplicationName": "my-app",
    "DeploymentGroupName": "production"
  },
  "roleArn": "arn:aws:iam::444455556666:role/PipelineDeployRole",
  "runOrder": 1
}
```

The console cannot create or edit actions that use another account's resources. Use the CLI: fetch the structure with `get-pipeline`, edit the JSON, remove the `metadata` block and run `update-pipeline`.

## Limits on artifacts

An action can consume an artifact only when one of these holds:

- the action is in the pipeline account;
- the artifact was created in the pipeline account, for an action in another account;
- the artifact was produced by an earlier action in the **same account** as the consuming action.

In short, you cannot hand an artifact from one non-pipeline account to another. A build in account B whose output a deployment in account C consumes does not work. Jenkins build actions do not support cross-account use at all.

## Following a deployment to find the gap

To diagnose a failure, walk through the run in order and ask which permission each step uses.

| Step | If it fails, check |
| --- | --- |
| The pipeline assumes the role in B | The `sts:AssumeRole` permission in A and the trust policy in B |
| The role reads the input artifact | Bucket policy, the role's S3 actions, and the key |
| The role starts the deployment | The deploy actions in the role's permissions policy |
| The instances download the revision | The instance role's S3 and key permissions |

Each step depends on the one before, so a fix can uncover the next missing permission. That is expected, not a sign that the first fix was wrong.

One more surprise is in the console. While signed in to account A you get an error if you open the details of the deployment that runs in account B. The pipeline view in A shows whether the action succeeded, but to read the CodeDeploy details you sign in to account B.

## Cross-Region is a different question

An action in another **Region** needs an artifact bucket in that Region. An action in another **account** needs a role, a bucket policy and a shared customer managed key. A scenario can require both, and solving one does not solve the other.

Secrets and container images shared across accounts follow the same two-sided idea: a resource policy where the thing lives and permission where the caller lives.

## How the exam asks about this

- *The pipeline deploys to another account and fails with access denied on the artifacts.* Switch to a customer managed key, share it, and allow the other account in the bucket policy.
- *Which encryption setting is required?* A customer managed key. The `aws/s3` managed key cannot be shared, and a bucket policy alone does not let anyone decrypt.
- *How does the pipeline act in account B?* It assumes a role there, named in the action's `roleArn`. Long-term access keys stored in the pipeline are never the answer.
- *The console will not add the cross-account action.* Use the CLI.
- *Traps.* Granting S3 access without key access, or key access without S3 access. Referring to the key by alias. Giving the pipeline service role permission to assume the role but omitting the trust policy, or the reverse.

## Recap

- Cross-account needs a role to act and a shared customer managed key plus bucket policy to read artifacts.
- The pipeline service role assumes the role; the role trusts that service role.
- The instances or other consumers need S3 and key access too.
- Use the key ARN, edit with the CLI, and do not pass artifacts between two non-pipeline accounts.

## Sources

- [Create a pipeline that uses resources from another AWS account](https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html)
- [Configure server-side encryption for artifacts](https://docs.aws.amazon.com/codepipeline/latest/userguide/S3-artifact-encryption.html)
- [Input and output artifacts](https://docs.aws.amazon.com/codepipeline/latest/userguide/welcome-introducing-artifacts.html)
- [Using server-side encryption with AWS KMS keys](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html)

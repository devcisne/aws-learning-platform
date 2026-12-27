## What this lesson adds

"Configuring a function" introduced layers: a layer is a .zip of extra code or data that Lambda extracts into `/opt`, a function takes up to five, and they work only with .zip packages. This lesson is about the work around them: laying out the archive, releasing and attaching versions, what happens when something is deleted, and sharing across accounts.

Layers solve organization problems. They keep the function's own package small, let dependencies change on a different schedule from code, and let many functions reuse one build. They do **not** buy space: the unzipped function package and all its layers together must still fit in 250 MB.

## Put files where the runtime looks

Extraction into `/opt` is not enough. Each runtime searches only certain folders there, so the archive must contain those folders.

| Runtime | Path inside the layer .zip |
| --- | --- |
| Python | `python/` or `python/lib/python3.x/site-packages/` |
| Node.js | `nodejs/node_modules/` or `nodejs/nodeNN/node_modules/` |
| Java | `java/lib/` |
| Ruby | `ruby/lib/` or `ruby/gems/3.4.0/` |
| Any runtime | `bin/` (on `PATH`), `lib/` (shared libraries) |

The classic mistake is zipping the libraries at the top level of the archive. Publishing succeeds, attaching succeeds, and the import fails at run time.

A Python layer build, using Linux wheels so that it also works when run on a laptop:

```bash
set -euo pipefail
rm -rf python layer.zip

pip install -r requirements.txt \
  --platform manylinux_2_28_x86_64 --implementation cp \
  --python-version 3.13 --only-binary=:all: \
  --target python/
zip -r layer.zip python/ -x '*__pycache__*'
```

And a Node.js one, which installs into `nodejs/node_modules`:

```bash
set -euo pipefail
rm -rf nodejs layer.zip

mkdir -p nodejs
npm install --prefix nodejs lodash
zip -r layer.zip nodejs/
```

Build with the same language version the function uses, and make native modules match Linux and the function's architecture. Docker is the recommended way to get a Linux build environment.

## Publishing and attaching versions

A **layer** is the parent, with its own ARN, description and tags. Each publish creates a numbered **layer version** that never changes. A function attaches an exact version ARN; there is no "latest" reference. So releasing a new dependency set takes two steps: publish, then update every function that should use it.

```bash
set -euo pipefail

# Keep the ARN that THIS publish returned
LAYER_ARN=$(aws lambda publish-layer-version \
  --layer-name shared-deps \
  --zip-file fileb://layer.zip \
  --compatible-runtimes python3.13 \
  --query LayerVersionArn --output text)

# The list replaces the current one: name every layer the function needs
aws lambda update-function-configuration \
  --function-name orders \
  --layers "$LAYER_ARN" \
  arn:aws:lambda:us-east-1:123456789012:layer:observability:4
```

Two details in that script matter. First, if two pipelines publish at the same time, asking afterwards for the highest version number could give you the other pipeline's build, so use the ARN your own publish returned. Second, `--layers` **replaces** the whole list. A script that passes only the new ARN silently detaches the others.

The order of the list is the order in which Lambda merges the layer contents, so keep it deliberate. If the same library is both in a layer and in the function package, the function package wins. A layer copy, in turn, wins over the library bundled with the runtime, which is how a layer can pin an SDK version.

Layers are part of the function's configuration, so a published function version keeps the layer versions it was published with. Publishing and aliases are covered in "Lambda events and errors".

## Finding what exists

Compatible runtimes and architectures are optional labels you can set when publishing. They help people find the right layer; `list-layers` can filter on them, and the console uses the runtime label when offering layers to add. They do not make incompatible binaries work.

```bash
aws lambda list-layers --compatible-runtime python3.13
aws lambda list-layer-versions --layer-name shared-deps
```

Each layer version kept in Lambda-managed storage also uses code storage, under the same quota as your .zip function versions: **300 GB** unzipped per Region, which cannot be increased. A pipeline that publishes on every commit fills it for nothing, so publish only when dependencies change. To go beyond the quota, use self-managed S3 code storage (reference mode), where Lambda reads the content from your bucket and it does not count.

## Deleting and revoking

Because a function holds a reference to an exact version, deleting is gentler than you might expect:

- After a layer version is deleted, functions that already use it **keep running** with its content. It can no longer be configured on a function.
- When permission to use a layer version is revoked, functions that already use it also keep running, but callers can no longer create **or update** a function to use it.
- Because `--layers` sends the whole list and Lambda checks every version in it, a later change to a function's layers fails if the list still names a revoked version. Expect the same for a deleted one, and replace it in that update.
- Version numbers are never reused. Delete version 3 and the next publish is version 4, even if you delete the whole layer and recreate it under the same name.

The consequence for security fixes is important. If a layer version contains a vulnerable library, deleting it removes nothing from the functions that use it. You must publish a fixed version and update each of those functions.

## Sharing across accounts

Using a layer version requires `lambda:GetLayerVersion` on it, checked when someone creates a function or updates its configuration with layers. The **caller** making that change needs it, such as a developer or a deployment role. This is not a permission the function uses while it runs.

- **Same account:** an identity-based policy that allows the action is enough.
- **Another account:** both sides must allow it. The owner adds a statement to the **layer version's** resource-based policy, and the consumer's caller has an identity-based policy that allows the action.

```bash
aws lambda add-layer-version-permission \
  --layer-name shared-deps --version-number 3 \
  --statement-id share-with-111122223333 \
  --action lambda:GetLayerVersion \
  --principal 111122223333
```

The layer itself has no resource policy, only its versions do. So every new version must be shared again. A version can also be shared with a whole AWS Organization (principal `*` plus `--organization-id`) or publicly. Sharing gives away the content: principals with access can download it, so keep secrets out. It also asks consumers for trust, because layer code runs with the permissions of **their** function's execution role. An organization can restrict which accounts' layers are allowed with a service control policy on the `lambda:Layer` condition key.

## When a layer is the wrong tool

- A **container image** function cannot use layers. Dependencies go into the image.
- For **Go and Rust**, the build produces one executable that already contains its dependencies. The documentation recommends against layers: they complicate the build and can lengthen cold starts.
- A single function with its own libraries gains little. A layer adds a second release step.
- Configuration that differs per environment belongs in environment variables or a configuration service, not in a new layer version for each environment.

## How the exam asks

- *Several functions bundle the same library, and updates are tedious.* Publish it as a layer. Remember that each function must then be moved to the new version.
- *Layer attached, import still fails.* Wrong folder inside the archive, or binaries built for another system or architecture.
- *After adding a layer, another one disappeared.* The update replaces the list.
- *Cross-account layer is denied.* Check both the layer version policy and the caller's identity policy. A grant to the function's execution role does not help the person or pipeline doing the deployment.
- *Trap: "publish a new version and functions pick it up".* They do not.
- *Trap: "delete the old version to force the upgrade".* Existing functions keep the old content.

## Recap

- The folder inside the archive decides whether the runtime finds the content.
- Versions are immutable; functions attach exact ARNs and `--layers` replaces the list.
- Precedence: function package, then layers, then runtime libraries.
- Deleting or unsharing does not stop functions already using a version, but once access is revoked they cannot keep it in a later layer update.
- Cross-account needs a layer version policy and the caller's identity policy.

## Sources

- [Managing Lambda function dependencies with layers](https://docs.aws.amazon.com/lambda/latest/dg/chapter-layers.html)
- [Packaging your layer content](https://docs.aws.amazon.com/lambda/latest/dg/packaging-layers.html)
- [Working with layers for Python Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/python-layers.html)
- [Working with layers for Node.js Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-layers.html)
- [Publishing and deleting layer versions](https://docs.aws.amazon.com/lambda/latest/dg/creating-deleting-layers.html)
- [Adding layers to functions](https://docs.aws.amazon.com/lambda/latest/dg/adding-layers.html)
- [Controlling access to Lambda layers](https://docs.aws.amazon.com/lambda/latest/dg/layers-permissions.html)
- [Working with .zip file archives for Python Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/python-package.html)

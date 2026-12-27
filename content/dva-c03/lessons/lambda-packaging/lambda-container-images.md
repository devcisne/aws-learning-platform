## Why package a function as an image

A container image function ships everything: operating system files, the language runtime, your code and its dependencies. The uncompressed image can be up to **10 GB**, against 250 MB for an unzipped .zip package with its layers. That makes images the answer for large dependencies such as machine learning libraries, for a language or version without a managed runtime, and for teams that already build and scan containers.

It is still a Lambda function: Lambda runs it, scales it and calls your handler. Running containers on Amazon ECS or EKS is the separate "Containers" topic.

## The image contract

Not every Docker image works. Lambda requires that:

- the image implements the **Lambda runtime API**, through a **runtime interface client**;
- it runs on a **read-only file system**, with only `/tmp` writable (512 MB to 10,240 MB, as configured);
- the default user can read every file the code needs (Lambda supplies a least-privileged Linux user, so no `USER` line is required);
- it is Linux, and targets exactly **one architecture**. Multi-architecture images are not supported.

There are three kinds of base image:

| Base image | Runtime interface client |
| --- | --- |
| AWS base image for a language | Already included, with the runtime and a local emulator |
| AWS OS-only base image | You add it (the emulator is included); common for Go and Rust |
| Any other (Alpine, Debian, your own) | You add it |

With an AWS base image the Dockerfile is short. `CMD` names the handler and `LAMBDA_TASK_ROOT` is where code belongs:

```dockerfile
FROM public.ecr.aws/lambda/python:3.13

COPY requirements.txt ${LAMBDA_TASK_ROOT}
RUN pip install -r requirements.txt

COPY app.py ${LAMBDA_TASK_ROOT}
CMD ["app.handler"]
```

With your own base image, you install the client (`awslambdaric` for Python, `aws-lambda-ric` for Node.js), set it as the `ENTRYPOINT`, and pass the handler in `CMD`. A **multi-stage build** keeps compilers and other build tools out of the final image, which makes it smaller and quicker to become active.

Watch for software that expects to write outside `/tmp`. The documented Node.js example on a Debian base points the npm cache to `/tmp` for exactly this reason.

## Build, push, create

Lambda does not build images and does not pull from your laptop. You build locally or in a pipeline, push to an **Amazon ECR** repository, and give Lambda the image URI. The repository must be in the **same Region** as the function. It can be in another account.

```bash
set -euo pipefail
REGISTRY=111122223333.dkr.ecr.us-east-1.amazonaws.com
IMAGE="$REGISTRY/orders:$(git rev-parse --short HEAD)"   # one tag per commit

docker buildx build --platform linux/amd64 --provenance=false -t "$IMAGE" .

aws ecr get-login-password --region us-east-1 |
  docker login --username AWS --password-stdin "$REGISTRY"
docker push "$IMAGE"

aws lambda create-function --function-name orders \
  --package-type Image --code ImageUri="$IMAGE" \
  --architectures x86_64 \
  --role arn:aws:iam::111122223333:role/orders-exec
```

`--platform` sets the architecture of the image whatever machine builds it, and `--architectures` sets the function's, which is `x86_64` by default. The two must change together: for arm64, build with `linux/arm64` **and** create the function with `--architectures arm64`. `--provenance=false` is required for the image to be compatible with Lambda.

## Test the image before pushing

The AWS base images, both language and OS-only, include a **runtime interface emulator**, which gives the container a local HTTP endpoint that behaves like an invocation:

```bash
docker run --platform linux/amd64 -p 9000:8080 "$IMAGE"

# In a second terminal
curl "http://localhost:9000/2015-03-31/functions/function/invocations" \
  -d '{"orderId": "123"}'
```

This catches a wrong `CMD` or a missing dependency in seconds, without a push or a deployment. For an image on a non-AWS base, the emulator is not there by default: build it into the image or install it on your machine and use it as the entry point. A local run does not prove that the function's permissions, network access or memory setting are right, so it complements a test in AWS rather than replacing it.

## A tag is resolved once

When you create or update the function, Lambda resolves the tag to a specific **image digest**. Pushing a new image under the same tag changes nothing in the running function. To release it, call `update-function-code`, even if the tag is unchanged:

```bash
aws lambda update-function-code --function-name orders \
  --image-uri "$IMAGE" --publish
```

`--publish` creates the new version in the same call, so you do not leave a gap in which someone else's update to `$LATEST` could be the thing you publish. A distinct tag per build also means two pipelines cannot overwrite each other's image under one shared name.

## Permissions to pull the image

Two parties need to read the repository: whoever creates the function, and Lambda itself.

The **user or role that creates the function** needs `ecr:BatchGetImage` and `ecr:GetDownloadUrlForLayer`, along with `ecr:GetRepositoryPolicy` and `ecr:SetRepositoryPolicy`. A deployment role with only Lambda permissions is not enough.

What must grant **Lambda** access depends on the accounts.

- **Same account:** either the identity-based policy on the execution role or the ECR **repository policy** is enough. A repository policy allows the `lambda.amazonaws.com` service principal the actions `ecr:BatchGetImage` and `ecr:GetDownloadUrlForLayer`. If the repository lacks them, Lambda tries to add them, which works only if the caller has permission to get and set the repository policy.
- **Cross-account:** both sides must allow those two actions. The repository policy in the owning account grants them to the consuming account and also to the Lambda service principal, typically limited with a condition on the function ARNs. In the consuming account, the identity-based policy of the role creating the function must allow them too.

The service principal statement matters after deployment too, because Lambda fetches the image again later.

## The function's state

Lambda **optimizes** an image before it can serve requests. A new function is `Pending` during that time and cannot be invoked; it then becomes `Active`. A deployment script should therefore wait after creating the function, and after updating its image it should wait for the update to finish before testing the new code.

Two later states surprise people:

- A function not invoked for several weeks becomes **`Inactive`** because Lambda reclaims the optimized copy. The next invocation is **rejected** and starts re-optimization. A caller that retries will succeed once the function is `Active` again.
- If Lambda can no longer get the image, because it was deleted or the permission was removed, the function goes to **`Failed`** and invocations return failures.

The second one is a release hazard. A clean-up rule that removes "old" images from ECR can remove the image a published function version still depends on. ECR lifecycle policies and tag rules belong to the "Containers" topic; the point here is to keep any image that a function still references.

## Zip or image

Choose .zip when the package fits, you want a managed runtime and a simple upload, or you rely on layers. Choose an image when the dependencies exceed the .zip limit, you need a custom operating system or runtime, or your tooling is already built around containers. Images cannot use layers, their code cannot be edited in the console, and you cannot switch an existing function between the two types. With images, updating the runtime and its patches means rebuilding from a newer base image and updating the function.

## How the exam asks

- *Dependencies of several gigabytes.* A container image. Layers and S3 upload do not raise the 250 MB limit.
- *Pushed a new image with the same tag, old code still runs.* Update the function code; publishing alone snapshots the digest already in use.
- *The team wants its own Linux distribution.* Add a runtime interface client to the image.
- *Cross-account repository, function cannot be created.* Both the repository policy and the caller's identity policy are needed.
- *First call after a long quiet period fails.* The image function had become `Inactive`.
- *Trap: an image in another Region.* The repository must be in the function's Region.

## Recap

- Up to 10 GB uncompressed, Linux, one architecture, read-only except `/tmp`.
- Non-AWS or OS-only bases need a runtime interface client.
- Build, push to ECR in the same Region, then create or update the function.
- Tags become digests; a new push needs `update-function-code`.
- Keep the image and the pull permission for as long as the function uses them.

## Sources

- [Create a Lambda function using a container image](https://docs.aws.amazon.com/lambda/latest/dg/images-create.html)
- [Deploy Python Lambda functions with container images](https://docs.aws.amazon.com/lambda/latest/dg/python-image.html)
- [Deploy Node.js Lambda functions with container images](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-image.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)

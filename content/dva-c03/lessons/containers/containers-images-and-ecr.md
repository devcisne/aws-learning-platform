## From source code to a running container

A container image is the package your application ships in: a base image, the files and libraries you add, and the command that starts it. The orchestrator (Amazon ECS or Amazon EKS) does not take your source code. It pulls an image from a **registry** and starts containers from it. Amazon Elastic Container Registry (Amazon ECR) is AWS's managed registry, with private repositories controlled by IAM and a separate public offering (ECR Public).

The path is always the same: write a Dockerfile, build the image, tag it with the repository's address, authenticate, push, and then refer to that address in the deployment definition. Lambda can also run functions from container images, which is covered later in "Lambda packaging".

## The Dockerfile

A Dockerfile is a text manifest that names the base image and describes what to install and what to run.

```dockerfile
FROM public.ecr.aws/amazonlinux/amazonlinux:latest
RUN yum install -y httpd && echo 'Hello World!' > /var/www/html/index.html
EXPOSE 80
CMD mkdir -p /var/run/httpd /var/lock/httpd && /usr/sbin/httpd -D FOREGROUND
```

- `FROM` picks the base image. This one comes from ECR Public.
- `RUN` executes while the image is built, so its result is baked into the image.
- `EXPOSE` states which port the container listens on.
- `CMD` is what runs when a container starts. Here it creates the directories Apache needs and then starts the server in the foreground.

The difference between `RUN` and `CMD` explains a whole class of behavior: what happens at build time is fixed in the image, and what happens at start time can differ per run. Values that differ between test and production are passed in when the container starts, through environment variables or secrets (next lesson), so that the same image serves both.

The image is built for a CPU architecture. On an ARM machine such as an Apple Silicon laptop, build with `--platform linux/amd64` when the tasks will run on x86_64.

## Authenticate and push

Docker cannot sign requests with IAM credentials itself. You exchange your AWS credentials for a temporary **authorization token** and give that to `docker login`, with the literal username `AWS`.

```bash
set -euo pipefail
REGION=us-east-1
ACCOUNT=111122223333
REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
IMAGE="$REGISTRY/web:$(git rev-parse --short HEAD)"   # one tag per commit

aws ecr get-login-password --region "$REGION" |
  docker login --username AWS --password-stdin "$REGISTRY"

docker build --platform linux/amd64 -t "$IMAGE" .
docker push "$IMAGE"
```

The script stops at the first failure, so a failed build never leads to a push.

Facts that scenarios rely on:

- The token from `get-login-password` is **regional** and valid for **12 hours**. A build agent that logged in yesterday has to log in again.
- You authenticate to each registry separately. Two accounts or two Regions mean two logins. (ECR also offers *global* tokens that work across Regions of one partition.)
- The token grants nothing extra. Your IAM permissions still decide what you can push or pull, and `ecr:GetAuthorizationToken` must be allowed by an IAM policy before you can log in at all.
- The repository has to exist before the push, unless a repository creation template creates it for you.
- If you leave the tag out, it is `latest`.

The full image name has the form `account.dkr.ecr.region.amazonaws.com/repository:tag`. An image can also be referred to as `repository@sha256:...`, its **digest**, which identifies one exact image rather than whatever a tag currently points to.

## Tags and immutability

A tag is a movable label. By default a later push of the same tag overwrites it, so `web:latest` or even `web:1.4` can mean one image today and another tomorrow. Two builds that push the same tag at the same time leave it on whichever finished last.

Turn on **tag immutability** to stop that. A push that reuses an existing tag then fails with `ImageTagAlreadyExistsException`.

```bash
aws ecr create-repository --repository-name web \
  --image-tag-mutability IMMUTABLE

# for a repository that already exists
aws ecr put-image-tag-mutability --repository-name web \
  --image-tag-mutability IMMUTABLE
```

The setting applies to the repository. You can exclude chosen tags from it with wildcard filters, for example to let `latest` keep moving while release tags stay fixed. With immutable tags, running the same commit through the script above a second time fails at the push; that is the protection working, and a pipeline should skip the build when the tag already exists rather than treat overwriting as normal.

## Lifecycle policies

Every build adds an image, and you pay for the data you store. A **lifecycle policy** cleans up a repository automatically. It is a list of rules, each with a priority, a selection and an action.

| Part of a rule | Choices |
| --- | --- |
| Which images | `tagged` (with tag patterns or prefixes), `untagged`, or `any` |
| Condition | more than N images, or N days since push, last pull or archiving |
| Action | `expire` (delete) or `transition` to archive storage |

How the rules interact:

- A **lower** priority number wins. An image is expired or archived by at most one rule, and an image that matches the tag selection of a higher-priority rule (lower number) cannot be taken by a lower-priority one (higher number).
- A rule with `tagStatus` `any` must have the highest number, so it is evaluated last.
- Listing several tag patterns in one rule selects only images that have tags matching **all** of them, not any of them.
- Count-based rules keep the newest images by push time.
- Eligible images are acted on within 24 hours, not instantly.

Run the **lifecycle policy preview** before applying a policy. It shows which images would be affected, so you find out that a broad pattern also matches your production releases before those images are gone.

A typical intent, such as "keep the last 30 release images and drop untagged ones after two weeks", becomes two rules: one for tags matching `release*` with a count of 30, and one for untagged images older than 14 days.

## Who can reach a repository

By default only the account that created a repository has access. Two policy types control it:

- **IAM policies**, attached to users and roles, can cover ECR as a whole or specific repository ARNs.
- **Repository policies** are resource-based policies on one repository. They are how you let another account pull.

Within one account, an allow in either is enough, and a deny wins. Across accounts, both sides have to allow, as covered in the IAM policies topic. Pulling an image needs `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer` and `ecr:GetAuthorizationToken`; the last one belongs in the caller's IAM policy.

## Scanning for vulnerabilities

ECR offers two kinds of scanning:

| | Basic | Enhanced (Amazon Inspector) |
| --- | --- | --- |
| Finds | operating system vulnerabilities | operating system and language package vulnerabilities |
| When | on push or manually | on push or continuously |

Enhanced scanning updates results as new vulnerabilities are published, and Inspector sends an event to EventBridge. That matters because an image that was clean when pushed can be vulnerable a month later. Switching between the two types makes the earlier scans unavailable until you switch back. AWS recommends configuring scanning at the registry level.

ECR can also **replicate** images across Regions and accounts, and **pull through cache** rules keep a copy of images from an upstream registry in your own.

## How the exam asks about this

Stems describe a pipeline or a deployment with one constraint.

- *"A release tag must always refer to the same image."* Tag immutability. A naming convention alone does not prevent an overwrite, and a lifecycle policy deletes images but does not protect tags.
- *"Storage costs keep growing; no custom code."* A lifecycle policy. A scheduled script would work but adds something to maintain.
- *"Docker push worked yesterday and is rejected today."* The 12-hour token expired. Creating new IAM access keys is not the fix.
- *"Find vulnerabilities in application libraries, including ones disclosed after the push."* Enhanced scanning. Basic scanning looks at the operating system, on push or on demand.
- *"Another account must pull the image."* A repository policy, plus IAM permissions on the other side. Making the repository public or copying access keys across is wrong.
- *Assuming an image change reaches running containers.* A push changes the registry, not containers that are already running.

## Recap

- Dockerfile, build, tag with the repository URI, log in, push.
- Log in with `get-login-password` and username `AWS`; regional tokens last 12 hours.
- Tags move unless the repository is immutable; digests never move.
- Lifecycle rules: lower priority number first, preview before applying, cleanup within 24 hours.
- Repository policy for cross-account access.
- Enhanced scanning adds language packages and continuous rescanning.

## Sources

- [Creating a container image](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/create-container-image.html)
- [What is Amazon ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/what-is-ecr.html)
- [Registry authentication](https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html)
- [Pushing a Docker image](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html)
- [Preventing image tags from being overwritten](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html)
- [Automate the cleanup of images](https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html)
- [Lifecycle policy properties](https://docs.aws.amazon.com/AmazonECR/latest/userguide/lifecycle_policy_parameters.html)
- [Repository policies](https://docs.aws.amazon.com/AmazonECR/latest/userguide/repository-policies.html)
- [Scan images for vulnerabilities](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html)
- [Using Amazon ECR images with Amazon ECS](https://docs.aws.amazon.com/AmazonECR/latest/userguide/ECR_on_ECS.html)

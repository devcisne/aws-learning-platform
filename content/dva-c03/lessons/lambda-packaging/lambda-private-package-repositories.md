## Why a private repository

Dependencies are fetched when a package or image is **built**. If every build pulls straight from a public registry, you have no single place to keep your organization's own libraries, and no control over what comes in. **AWS CodeArtifact** is a managed repository service for that: package managers such as npm, yarn, pip, twine, Maven, Gradle and NuGet point at it instead of, or in front of, the public registry. Its packages cannot be made publicly available.

It helps in two directions: your build **consumes** open-source dependencies through it, and your teams **publish** private packages to it so that several applications can share them.

## Domains, repositories and upstreams

- A **repository** holds package versions and has endpoints that package managers talk to. It is polyglot: one repository can hold npm, Python and Maven packages together.
- A **domain** groups repositories. Each repository belongs to exactly one domain and cannot move. Assets are stored once per domain however many repositories show them, all encrypted with one KMS key, and a domain policy can govern which accounts have access. The recommendation is one production domain for the organization.
- An **upstream** repository makes its packages available through the downstream repository's endpoint, so a client needs only one URL. A repository can have up to 10 upstreams.
- An **external connection** links a repository to a public one such as npmjs.com, PyPI or Maven Central. A requested package that is missing is fetched and stored. A repository can have only **one** external connection.

The intended design combines the last two: one repository in the domain holds the external connection to a given public registry, and team repositories set it as an upstream. Packages fetched once are then reused by everyone.

```bash
aws codeartifact associate-external-connection \
  --domain my-org --repository npm-store \
  --external-connection public:npmjs
```

In the console, connecting a public repository does this for you by creating a `-store` repository, such as `npm-store` or `pypi-store`, and adding it as an upstream.

## Authenticating a package manager

Package managers do not sign requests with AWS credentials. You use your AWS credentials to get a temporary **authorization token**, and the package manager presents the token.

The `login` command does both steps: it fetches a token and writes it with the repository endpoint into the tool's configuration (`~/.npmrc` for npm, `pip.conf` for pip). It supports npm, pip, twine, dotnet, nuget and swift.

```bash
aws codeartifact login --tool npm \
  --domain my-org --domain-owner 111122223333 \
  --repository team-orders
```

`--domain-owner` is needed when the domain belongs to another account. For tools `login` does not support, such as Maven and Gradle, fetch the token yourself and hand it over, preferably in an environment variable instead of a file that could end up in source control:

```bash
CODEARTIFACT_AUTH_TOKEN=$(aws codeartifact get-authorization-token \
  --domain my-org --domain-owner 111122223333 \
  --query authorizationToken --output text)
export CODEARTIFACT_AUTH_TOKEN
```

Tokens expire. The default lifetime is **12 hours**, configurable from 15 minutes to 12 hours. A build that stored a token yesterday fails today, so fetch one at the start of each build. When you are using an assumed role, the token's lifetime does not follow the role session unless you pass `--duration-seconds 0`, so a token can outlive the session that created it. Root users cannot get a token.

## Publishing, checking and revoking

Once a client is configured, the usual commands work against the repository. `npm publish` uploads a package; for Python, `twine` publishes (`login --tool twine`), while pip only installs. If an npm setup misbehaves, `npm ping` confirms that authentication works and that you are allowed to read the repository.

Manual configuration needs one more detail: `aws codeartifact get-repository-endpoint` returns the URL for a given package format, and the URL configured in the tool must end with a `/`.

A token stays valid until it expires, even if you wish it did not. To cut off access earlier, deny it in IAM: update the policy for the temporary credentials that created the token, or for a token created with IAM user keys, change the user's policy or delete the user. This is one reason to request short lifetimes for automated jobs.

## Permissions

Getting a token needs two permissions: `codeartifact:GetAuthorizationToken` and `sts:GetServiceBearerToken`. The second is easy to forget, and granting it in a CodeArtifact domain resource policy has no effect; it belongs on the IAM user or role. Reading packages needs `codeartifact:ReadFromRepository`, and looking up the endpoint needs `codeartifact:GetRepositoryEndpoint`.

A build role that only consumes packages:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "codeartifact:GetAuthorizationToken",
        "codeartifact:GetRepositoryEndpoint",
        "codeartifact:ReadFromRepository"
      ],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "sts:GetServiceBearerToken",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "sts:AWSServiceName": "codeartifact.amazonaws.com" }
      }
    }
  ]
}
```

A role that also publishes needs `codeartifact:PublishPackageVersion`. You can narrow `Resource` in the first statement for real use.

## In a CodeBuild project

The build role carries the permissions above, and the buildspec logs in during `pre_build`, before anything installs. No stored token or password is needed. CodeBuild and pipelines are taught in the "Pipelines" topic.

```yaml
version: 0.2
phases:
  pre_build:
    commands:
      - aws codeartifact login --tool npm --domain my-org --domain-owner 111122223333 --repository team-orders
  build:
    commands:
      - npm ci
```

For Python the pattern is the same with `--tool pip` and `pip install`. The installed libraries then go into your .zip or layer like any others: Lambda receives the packaged files, not a link to the repository.

`login` configures only the machine, or build environment, where it runs. An install that happens **inside a container**, as in `docker build` or `sam build --use-container`, does not see that `.npmrc` or `pip.conf`. The token has to be passed into the build, and the package manager inside configured to use it. For SAM, `--container-env-var` passes a variable to the build container. Do not put a token in `DockerBuildArgs`, which SAM does not redact.

## Protecting internal package names

Suppose your company publishes an internal package, and someone later publishes a public package with the same name. A build that accepts either source could pull the stranger's code. This is a **dependency substitution attack**.

**Package origin controls** decide, per package, where new versions may come from: `publish` (direct publishing) and `upstream` (upstream repositories and external connections), each `ALLOW` or `BLOCK`. The defaults follow how the first version arrived, when no package group restricts it:

| First version | Publish | Upstream |
| --- | --- | --- |
| Published directly | ALLOW | BLOCK |
| Ingested from a public source | BLOCK | ALLOW |

So an internal package is protected from public look-alikes, and a public package cannot be quietly replaced by a local publish. To publish your own patched version of a public package, you change the controls deliberately. CodeArtifact also refuses to publish a version that already exists in a reachable upstream or public repository. **Package groups** apply such controls to many packages that match a pattern.

## How the exam asks

- *Share internal libraries and cache public ones for many teams.* CodeArtifact, with one external connection and upstream relationships, rather than copying archives to S3.
- *Build stops authenticating after some hours.* The token expired; run `login` in every build.
- *`GetAuthorizationToken` is allowed but login is denied.* Add `sts:GetServiceBearerToken` to the role.
- *Maven or Gradle.* `get-authorization-token` and an environment variable, not `login`.
- *A public package shadows an internal one.* Package origin controls.
- *Trap: a long-lived registry password in the buildspec.* The build role can fetch a temporary token.
- *Trap: a layer instead of a repository.* A layer shares files with running functions; a repository serves package managers at build time.

## Recap

- Domain holds repositories; upstreams give one endpoint; one external connection per repository.
- `login` configures the tool with a temporary token, 12 hours by default.
- Token permissions: `codeartifact:GetAuthorizationToken` plus `sts:GetServiceBearerToken`.
- Log in during `pre_build`; dependencies end up inside your package.
- Origin controls block dependency substitution.

## Sources

- [What is AWS CodeArtifact?](https://docs.aws.amazon.com/codeartifact/latest/ug/welcome.html)
- [AWS CodeArtifact concepts](https://docs.aws.amazon.com/codeartifact/latest/ug/codeartifact-concepts.html)
- [Domain overview](https://docs.aws.amazon.com/codeartifact/latest/ug/domain-overview.html)
- [Working with upstream repositories](https://docs.aws.amazon.com/codeartifact/latest/ug/repos-upstream.html)
- [Connect a CodeArtifact repository to a public repository](https://docs.aws.amazon.com/codeartifact/latest/ug/external-connection.html)
- [AWS CodeArtifact authentication and tokens](https://docs.aws.amazon.com/codeartifact/latest/ug/tokens-authentication.html)
- [Configure and use npm with CodeArtifact](https://docs.aws.amazon.com/codeartifact/latest/ug/npm-auth.html)
- [Configure and use pip with CodeArtifact](https://docs.aws.amazon.com/codeartifact/latest/ug/python-configure-pip.html)
- [Using npm packages in CodeBuild](https://docs.aws.amazon.com/codeartifact/latest/ug/using-npm-packages-in-codebuild.html)
- [Using Python packages in CodeBuild](https://docs.aws.amazon.com/codeartifact/latest/ug/using-python-packages-in-codebuild.html)
- [Editing package origin controls](https://docs.aws.amazon.com/codeartifact/latest/ug/package-origin-controls.html)

## What CodeBuild needs

AWS CodeBuild runs your build and test commands in a **build environment**: an operating system, a language runtime and tools. You describe a build with a **build project**, which says where the source comes from, which environment to use, which commands to run and where to put the output. While it runs, the build sends logs to Amazon CloudWatch Logs, which is where you look when it fails.

The commands usually live in a **buildspec**, a YAML file. By default it is named `buildspec.yml` and sits at the **root of the source**. You can point the project at another path (such as `config/buildspec.yml`), at a file in an S3 bucket in the same Region, or type the commands into the project itself. A project has one buildspec, but a single build can override it with `buildspecOverride` on `start-build`. That makes permission to start builds sensitive: whoever can override the buildspec can change what runs.

## Phases

The buildspec groups commands into four phases with fixed names, in this order:

| Phase | Typical use |
| --- | --- |
| `install` | Tools and runtime versions |
| `pre_build` | Sign in to a registry, fetch dependencies |
| `build` | Compile and test |
| `post_build` | Package, push an image, notify |

Use `version: 0.2`. In that version all commands run in the same shell, so a `cd` or an exported variable carries over to later commands. In version 0.1 each command ran on its own.

Here is a buildspec for a Python application:

```yaml
version: 0.2

env:
  variables:
    APP_ENV: "test"
  parameter-store:
    API_TOKEN: /myapp/build/api-token
  exported-variables:
    - IMAGE_TAG

phases:
  install:
    runtime-versions:
      python: 3.x
    commands:
      - pip install -r requirements.txt pytest
  build:
    commands:
      - export IMAGE_TAG="$CODEBUILD_RESOLVED_SOURCE_VERSION"
      - pytest --junitxml=reports/unit.xml
      - mkdir -p dist
      - pip install -r requirements.txt --target dist
      - cp -r app dist/
    finally:
      - echo "Test step finished"

reports:
  unit-tests:
    files:
      - unit.xml
    base-directory: reports

artifacts:
  files:
    - '**/*'
  base-directory: dist
```

The second `pip install` puts the dependencies into `dist`, the folder that becomes the artifact. Packages installed only in the build environment are not part of the output.

Within a phase, commands run one at a time. If one fails, the remaining `commands` are skipped, so the copy never happens after a failed test. The `finally` block still runs, which makes it the place for cleanup.

You can set `on-failure` on a phase to `ABORT`, `CONTINUE` or a `RETRY` form. A retry runs **the build** again, not only that phase (plain `RETRY` does so up to three times). It applies only to CodeBuild's EC2 compute images, not to Lambda compute or reserved capacity.

Do not assume that a command in a later phase runs only after success. CodeBuild sets `CODEBUILD_BUILD_SUCCEEDING` to `1` or `0`, so a step that publishes something should check it:

```yaml
  post_build:
    commands:
      - |
        if [ "$CODEBUILD_BUILD_SUCCEEDING" = "1" ]; then
          ./publish.sh
        fi
```

## Environment variables and secrets

The `env` section defines variables in three ways:

- `variables`: plain text. Never put secrets here; the console and CLI can show them.
- `parameter-store`: the value is the **name** of a Systems Manager parameter. The CodeBuild service role needs `ssm:GetParameters`.
- `secrets-manager`: a reference written `secret-id:json-key:version-stage:version-id`. Only the secret ID is required. By default you get the `AWSCURRENT` version. For a secret in another account, use its ARN.

```yaml
env:
  secrets-manager:
    DB_PASSWORD: "prod/db:password"
```

As for any caller that reads a secret, the service role also needs `secretsmanager:GetSecretValue` on it.

CodeBuild masks these values in logs, but only the **exact** stored value. A command that Base64-encodes or reformats a secret produces a different string that appears in clear text. Store it in the form the build uses.

The same variable name can be set in three places. A value passed when the build is **started** wins over the **project** definition, which wins over the **buildspec**. So a buildspec value is a default. Names starting with `CODEBUILD_` are reserved.

CodeBuild also provides variables of its own, among them `AWS_REGION`, `CODEBUILD_BUILD_NUMBER` and `CODEBUILD_RESOLVED_SOURCE_VERSION`. The last is the commit ID for Git sources, which makes it a good image tag: builds of different commits do not overwrite each other's tag. In a pipeline it holds the source revision that CodePipeline provides, which for an S3 source exists only with bucket versioning and is not a commit ID. A project whose own source is Amazon S3 never gets this variable.

## Artifacts

The `artifacts` section says which files to keep. `files` is required within it, `base-directory` chooses the folder to take them from, `discard-paths: yes` flattens folders, and `exclude-paths` leaves files out. You can omit the whole section if the build only runs tests or pushes a container image.

## Inside a pipeline

A CodeBuild action in CodePipeline can be a `build` or a `test` action. It takes 1 to 5 input artifacts and produces up to 5.

- With several inputs you must set `PrimarySource`. The buildspec is read from that artifact, in `$CODEBUILD_SRC_DIR`; each other input is in `$CODEBUILD_SRC_DIR_<artifactName>`.
- With one output, the plain `artifacts` section is enough. With more, each must be declared under `secondary-artifacts`, with identifiers that **match the pipeline's output artifact names**. The top-level `files` entry is still required.
- Variables listed in `exported-variables` become the action's output variables, so a later action can read `#{BuildVariables.IMAGE_TAG}` if the build action's namespace is `BuildVariables`. Parameter Store and Secrets Manager values specified in the project, and names starting with `AWS_`, cannot be exported.
- The action can pass `EnvironmentVariables` of type `PLAINTEXT` (the default), `PARAMETER_STORE` or `SECRETS_MANAGER`, so one project serves several stages.
- The action can also replace project settings for its builds. `BuildspecOverride` supplies a different buildspec. `ServiceRoleArnOverride` runs the build with another role, for example a narrower one per pipeline; it must be in the project's account and trust CodeBuild, and both the pipeline service role and whoever creates or updates the pipeline need `iam:PassRole` on it.

A concrete case: a pipeline has a source action for the application and another for shared configuration. The build action takes both, with the application as `PrimarySource`. The buildspec is read from the application, and it copies what it needs from `$CODEBUILD_SRC_DIR_ConfigSource`, where `ConfigSource` is the name of the second artifact.

## Reports, cache and VPC access

The `reports` section turns test result files into reports in a **report group**, which CodeBuild creates for you. JUnit XML is the default format; other test formats and several code coverage formats are accepted. Reports **expire after 30 days**. To keep results longer, have the report group export the raw files to S3.

A **cache** keeps reusable files such as downloaded dependencies between builds. A project can use an S3 cache or a local cache, the latter with source, Docker layer or custom modes. The Docker layer mode is for Linux and needs privileged mode. With a cache key such as a hash of your lock file, an unchanged lock file restores the same cache, and fallback keys match by prefix when there is no exact hit.

```yaml
cache:
  key: npm-$(codebuild-hash-files package-lock.json)
  fallback-keys:
    - npm-
  paths:
    - 'node_modules/**/*'
```

By default a build cannot reach resources in your VPC. To run integration tests against a private database, configure the project with the VPC ID, **private** subnets and security groups. The build then needs a NAT gateway or NAT instance to reach public endpoints; an internet gateway alone does not work. Shared VPCs are not supported.

## How the exam asks about this

- *Where are the build commands?* In `buildspec.yml` at the source root, unless the project says otherwise.
- *A build needs a password without storing it in the repository.* The `secrets-manager` or `parameter-store` mapping plus the role's permission, not `variables`.
- *A secret appears in the log.* A command transformed it, so masking no longer matched.
- *A test database sits in a private subnet.* Configure VPC access on the build project.
- *Builds spend minutes downloading dependencies.* Enable caching.
- *Traps.* A buildspec variable does not override the project's value. An internet gateway without NAT does not give a VPC build internet access. Secondary artifact identifiers that differ from pipeline artifact names do not connect.

## Recap

- `buildspec.yml` at the root; phases `install`, `pre_build`, `build`, `post_build`; `finally` runs even if that phase's commands fail.
- Start-build values beat project values, which beat buildspec values.
- Secrets come from Parameter Store or Secrets Manager and are masked only verbatim.
- Artifacts leave through `artifacts`; variables leave through `exported-variables`.
- Reports last 30 days; VPC builds use private subnets and NAT.

## Sources

- [Concepts](https://docs.aws.amazon.com/codebuild/latest/userguide/concepts.html)
- [Build specification reference for CodeBuild](https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html)
- [Environment variables in build environments](https://docs.aws.amazon.com/codebuild/latest/userguide/build-env-ref-env-vars.html)
- [Cache builds](https://docs.aws.amazon.com/codebuild/latest/userguide/build-caching.html)
- [Test reports](https://docs.aws.amazon.com/codebuild/latest/userguide/test-reporting.html)
- [VPC support](https://docs.aws.amazon.com/codebuild/latest/userguide/vpc-support.html)
- [AWS CodeBuild build and test action reference](https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CodeBuild.html)

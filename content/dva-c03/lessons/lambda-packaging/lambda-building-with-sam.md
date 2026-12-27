## The problem a build tool solves

The earlier lessons built packages by hand: install dependencies for the right platform, arrange folders, zip, upload, point the function at the result. Every step is a chance to ship the wrong thing. The **AWS SAM CLI** does this from the same template that describes the application. Writing SAM and CloudFormation templates is the "Infrastructure as code" topic; here the subject is what gets built and packaged.

`sam build` reads the template, resolves each function's dependencies from its **manifest file** (`requirements.txt` for Python, `package.json` for Node.js), prepares the code, and writes the result to a `.aws-sam/build` directory together with a copy of the template whose paths point at the built files. `sam local` and `sam deploy` then use that directory.

```bash
sam build          # everything: functions and layers
sam build OrdersFunction     # one resource, by logical ID
sam build --parallel         # build functions and layers at the same time
```

Three habits follow from how that directory works:

- Never edit files under `.aws-sam/build`; the next build overwrites them. Change the source and build again.
- After changing the source, rebuild before testing locally, or you will test the old build.
- `sam build` runs the build tools and scripts your project defines, so review an unfamiliar project before building it.

For a .zip function the artifacts are **not zipped yet** at this stage, so they can be used for local testing. Zipping happens at deployment. For an image function, the build creates a container image locally.

## Building for the right environment

By default the build runs with the tools on your machine. That has two problems: the language tool might not be installed, and compiled dependencies would be built for your operating system.

```bash
sam build --use-container
```

This builds inside a Docker container that behaves like the Lambda environment, so natively compiled packages come out in the right format. It needs Docker. It is the usual answer when a library with compiled parts works locally and fails after deployment, and it also means a build server does not need the language toolchain installed.

The target **architecture** comes from the function's `Architectures` property, with `x86_64` as the default.

Build containers do not see your shell's variables. If a build needs one, such as a token for a private dependency, pass it with `--container-env-var` or a `--container-env-var-file`.

## Reproducible Node.js installs

For Node.js you can have the build use `npm ci`, which installs from the lock file. It requires a `package-lock.json` or `npm-shrinkwrap.json` in the function's code folder.

```yaml
  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: api/
      Handler: app.handler
      Runtime: nodejs22.x
    Metadata:
      BuildProperties:
        UseNpmCi: True
```

## Building layers

A layer is declared as `AWS::Serverless::LayerVersion`, and a function refers to it in its `Layers` list. To have SAM **build** the layer's content, add a `Metadata` section with a `BuildMethod`: a runtime identifier, or `makefile`.

```yaml
Resources:
  DepsLayer:
    Type: AWS::Serverless::LayerVersion
    Properties:
      ContentUri: deps/            # holds requirements.txt
      CompatibleRuntimes:
        - python3.13
    Metadata:
      BuildMethod: python3.13
      BuildArchitecture: x86_64

  OrdersFunction:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: orders/
      Handler: app.handler
      Runtime: python3.13
      Layers:
        - !Ref DepsLayer
```

Without `BuildMethod`, SAM does not build the layer; it only copies what is already there, which must then be laid out correctly by you. This is a common cause of a layer that deploys and then cannot be imported.

`!Ref` ties the function to the layer version this template creates, so you do not copy ARNs by hand. You can also list the ARN of an existing layer version, for example one that a platform team publishes.

With `BuildMethod: makefile`, the folder in `ContentUri` contains a `Makefile` with a target named `build-` plus the layer's logical ID. Its commands copy the output to `$(ARTIFACTS_DIR)`, in the layout the runtime expects, such as a `python/` subfolder. Use it when a standard dependency install is not enough, for example to copy your own modules next to the third-party ones. Recipe lines in a Makefile must start with a tab:

```make
build-DepsLayer:
	mkdir -p "$(ARTIFACTS_DIR)/python"
	cp *.py "$(ARTIFACTS_DIR)/python"
	python -m pip install -r requirements.txt -t "$(ARTIFACTS_DIR)/python"
```

A layer can also be built on its own with `sam build DepsLayer`, which saves time while you are only changing dependencies. Building a function by its logical ID also builds the layers in the same template that it depends on, provided they have a `BuildMethod`.

When you test with `sam local`, a layer referenced by the ARN of an already published version is downloaded and cached on your machine, then overlaid on the image that runs the function. You can therefore test against the same shared layer version that the deployed function will use.

## Building images

For an image function, set `PackageType: Image` and describe the Docker build in `Metadata`. The handler can be set, or overridden, with `ImageConfig`.

```yaml
  ReportFunction:
    Type: AWS::Serverless::Function
    Properties:
      PackageType: Image
      ImageConfig:
        Command: ["app.handler"]
    Metadata:
      Dockerfile: Dockerfile
      DockerContext: ./report
      DockerTag: v1
```

There is no `Runtime` here, because the image carries it. `DockerBuildArgs` can pass build arguments, but SAM does not redact them, so never put passwords or tokens there.

## Deploying the build

CloudFormation cannot read files on your disk. `sam deploy` (or `sam package`) therefore uploads the local artifacts, .zip contents and container images alike, to AWS and rewrites the template to point to them. For a .zip function, `CodeUri` changes from a folder to an `s3://` location.

```bash
sam build --use-container
sam deploy --guided     # first time: asks for stack name, Region and so on
```

The answers can be saved to `samconfig.toml`, after which `sam deploy` reuses them, which suits pipelines. Since SAM uploads through S3, a .zip larger than 50 MB needs no manual upload step, but the 250 MB unzipped limit still applies.

Not every function has to be built by SAM. Point `CodeUri` at an artifact built elsewhere and add `SkipBuild: True` in its `Metadata`; `sam build` leaves it alone and still builds the rest:

```yaml
  LegacyFunction:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: built-resources/legacy.zip
      Handler: TimeHandler::handleRequest
      Runtime: java21
    Metadata:
      SkipBuild: True
```

This fits a repository where one function already has its own build, such as a Java project that produces its archive with Gradle or Maven, while the other functions are left to SAM. The responsibility moves with it: SAM will deploy whatever file is at that path, so the pipeline must run the other build first and stop if it fails.

The split of work across the three commands is worth keeping straight:

| Command | What it does with your artifacts |
| --- | --- |
| `sam build` | Resolves dependencies and writes `.aws-sam/build` |
| `sam local invoke` | Runs the function locally from those files |
| `sam deploy` | Uploads the artifacts and deploys the stack |

## How the exam asks

- *A native library fails after `sam deploy` from a laptop.* Build with `sam build --use-container`.
- *The layer deploys but the function cannot import from it.* Look for a missing `BuildMethod` or the wrong folder layout.
- *Code changed but the old behavior is tested locally.* The build directory is stale; run `sam build` again.
- *Least effort to package and upload code with a template.* `sam build` then `sam deploy`, rather than hand-made zips and S3 copies.
- *Trap: a secret in `DockerBuildArgs`.* It is not hidden.
- *Trap: expecting `sam build` to deploy.* It only prepares artifacts.

## Recap

- `sam build` turns manifests and source into `.aws-sam/build`; `sam deploy` uploads it.
- `--use-container` gives a Lambda-like build environment for compiled dependencies.
- `BuildMethod` makes SAM build a layer; `UseNpmCi` installs from the lock file.
- Image functions take their Docker settings from `Metadata`.
- Keep secrets out of build arguments.

## Sources

- [Introduction to building with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-build.html)
- [Default build with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-build.html)
- [Building Lambda layers in AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/building-layers.html)
- [Increase efficiency using Lambda layers with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-layers.html)
- [How AWS SAM uploads local files at deployment](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/deploy-upload-local-files.html)
- [Deploy Node.js Lambda functions with .zip file archives](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-package.html)

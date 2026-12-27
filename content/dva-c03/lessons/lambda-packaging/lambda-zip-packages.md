## Two package types, chosen once

Lambda runs your code from a **deployment package**: either a .zip file archive or a container image. The choice is made when the function is created and cannot be changed afterwards. A function that outgrows the .zip format is not converted; you create a new function with the image package type and move its triggers and callers to it.

With a .zip package you pick a managed runtime and ship your code plus whatever it needs. With an image you ship the whole stack, and that gets its own lesson. Everything here is about .zip.

One storage detail: by default Lambda keeps its own copy of the uploaded code. With **self-managed S3 code storage** (reference mode), Lambda reads the source from your bucket when the function is created or updated instead of storing a separate copy. It does not go back to your bucket on every cold start.

## What goes where inside the archive

Lambda unzips the package into `/var/task`, and that directory is the first place the Python and Node.js runtimes look when your code imports something. So the layout inside the archive matters:

- The file that contains the handler must be at the **root** of the archive. If you zip the project folder itself, the handler ends up one level down and Lambda cannot run it.
- For **Python**, the installed dependencies sit at the root as well, next to the handler file.
- For **Node.js**, the dependencies are in a `node_modules` folder at the root, next to the handler file.

A Python build installs dependencies into a separate folder, zips the folder's **contents**, then adds the handler:

```bash
set -euo pipefail          # stop on the first failure, never ship half a build
rm -rf package function.zip   # start clean so old files cannot slip in

pip install --target ./package -r requirements.txt
(cd package && zip -r ../function.zip . -x '*__pycache__*')   # no local bytecode
zip function.zip lambda_function.py
```

The Node.js equivalent installs into the project and then names what belongs in the archive:

```bash
set -euo pipefail
rm -f function.zip   # zip adds to an existing archive, keeping deleted files

npm install
zip -r function.zip index.mjs package.json node_modules
```

Listing the contents matters: zipping the whole folder with `.` would also ship whatever else is in it, such as a `.env` file with secrets or the `.git` directory.

Compiled languages follow the same idea with their own tools. A Java package is a .zip or JAR that holds your compiled code and its dependencies, built for example with the Maven Shade plugin or a Gradle zip task.

Lambda uses POSIX file permissions. Non-executable files need `644`, and directories and executables need `755`. A package built with unusual permissions on a developer machine can fail even though every file is present.

## Dependencies the runtime already has

The managed runtimes include some libraries, among them an AWS SDK: Boto3 for Python and version 3 of the JavaScript SDK for Node.js. You can use it without packaging anything, which is convenient for a small function written in the console editor.

The catch is that Lambda updates those libraries on its own schedule. If your code depends on a particular behavior, or if you package one library that the SDK also depends on (such as `urllib3`) but not the SDK itself, an update can leave you with mismatched versions and a function that starts failing without any deployment on your side. The recommendation for Python is to package **all** dependencies, Boto3 included. A copy in your package takes precedence over the runtime's copy, and also over a copy in a layer.

Under the shared responsibility model, what you put in the package is yours to patch: updating a dependency means building a new .zip and deploying it.

For Node.js, the documentation recommends bundling with a tool such as `esbuild` or `rollup` where possible: fewer files to read means less I/O and better performance than a large `node_modules` tree.

## Native code and architecture

Pure Python packages can be installed on any machine. Libraries with C or C++ parts, such as NumPy or Pandas, contain compiled binaries for one operating system and one processor architecture. A package built on a macOS or Windows laptop can install cleanly, pass local tests and then fail to import in Lambda, which runs Amazon Linux.

The fix is to get Linux binaries that match the function's architecture. With pip you can ask for the right prebuilt wheel:

```bash
set -euo pipefail
rm -rf package function.zip   # remove binaries built for this machine

pip install -r requirements.txt \
  --platform manylinux_2_28_x86_64 \
  --implementation cp \
  --python-version 3.13 \
  --only-binary=:all: --upgrade \
  --target package
(cd package && zip -r ../function.zip . -x '*__pycache__*')
zip function.zip lambda_function.py
```

For `arm64` the platform tag is `manylinux_2_28_aarch64`. These tags apply to Python 3.12 and later, which run on Amazon Linux 2023. Python 3.11 and earlier run on Amazon Linux 2 and use the `manylinux2014` tags. If a library is published only as source, build it on the same Amazon Linux operating system, for instance on an EC2 instance.

The same reasoning tells you to leave `__pycache__` folders out: bytecode compiled on a different system might not be compatible. It also means that switching a function's architecture requires a new package built for it.

## Getting the package to Lambda

How you upload depends on the size of the **zipped** file.

| Situation | What to do |
| --- | --- |
| Up to 50 MB zipped | Upload directly (console, CLI, SDK) |
| Larger than 50 MB zipped | Put it in S3 and point Lambda at the object |
| Over 250 MB unzipped | Not possible as .zip; use an image |

The 250 MB quota covers the unzipped contents of the package **and all its layers and custom runtimes**. Going through S3 only changes how the file travels; it does not raise the unzipped limit.

```bash
# Direct upload
aws lambda update-function-code --function-name orders \
  --zip-file fileb://function.zip

# Through S3; with the CLI the bucket must be in the function's Region
aws s3 cp function.zip s3://amzn-s3-demo-bucket/orders/function.zip
aws lambda update-function-code --function-name orders \
  --s3-bucket amzn-s3-demo-bucket --s3-key orders/function.zip
```

The console code editor works only for Node.js, Python and Ruby functions with a small package, and saving there also produces a .zip. CloudFormation can carry short Node.js or Python code inline in the template (the `ZipFile` field), but inline code cannot include external dependencies. AWS SAM, covered later in this topic, builds and uploads packages for you.

Updating code changes the unpublished version, `$LATEST`. Publishing versions and shifting an alias to them is taught in "Lambda events and errors", and is how a new package reaches production safely.

## How the exam asks

The stem usually gives a symptom or a constraint and asks for the smallest correct change.

- *Import fails in Lambda but works on the developer's machine.* Think about where the binaries were built: wrong operating system or architecture. Raising memory or timeout does nothing for a library that cannot load.
- *Handler or module not found after zipping the project folder.* The handler or dependencies are not at the root of the archive.
- *Upload rejected because the file is larger than 50 MB.* Upload through S3. If the **unzipped** size is over 250 MB, S3 does not help.
- *Function broke although nobody deployed.* A runtime-provided library changed. Package your own pinned copy.
- *"Switch the existing function to a container image."* Not possible; a new function is needed.
- *Trap: moving libraries into layers to get under 250 MB.* Layers count toward the same total.

## Recap

- The package type is fixed for the life of the function.
- Handler at the root; Python dependencies at the root, Node.js dependencies in `node_modules`.
- Package your own dependencies to control versions; your copy wins over the runtime's and a layer's.
- Build native libraries for Linux and for the function's architecture.
- 50 MB zipped for direct upload, then S3; 250 MB unzipped including layers.

## Sources

- [Deploying Lambda functions as .zip file archives](https://docs.aws.amazon.com/lambda/latest/dg/configuration-function-zip.html)
- [Working with .zip file archives for Python Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/python-package.html)
- [Deploy Node.js Lambda functions with .zip file archives](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-package.html)
- [Deploy Java Lambda functions with .zip or JAR file archives](https://docs.aws.amazon.com/lambda/latest/dg/java-package.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)

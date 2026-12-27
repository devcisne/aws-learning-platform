## A shorter path for web apps

A CodePipeline pipeline is something you assemble. **AWS Amplify** instead builds, hosts and deploys a web application for you: it detects the framework (Next.js, Nuxt, Astro and others), sets up the build and handles the infrastructure and IAM.

The AWS pages behind this lesson describe the current AWS Amplify (Amplify Gen 3), with its `aws amplifygen3` commands. The earlier **Amplify Hosting** service has its own user guide, which this lesson does not cover. When a scenario names Amplify, look for the underlying idea: environments, Git branches and automatic deployments.

## Apps, environments and deployments

An **app** is one web application. It contains **environments**, which are isolated deployment targets. Every app starts with `preview` and `production`, which cannot be removed, and you can add others such as `staging` or `qa`.

Each environment has its own URL, environment variables and secrets, integrations, domains and **IAM role**. That role controls which AWS resources the environment's build and runtime can reach. By default it has the minimum the connected integrations require.

A **deployment** is an immutable snapshot with its own URL. An environment serves one deployment at a time through a stable **leader URL**. To roll back, you make an earlier deployment active; the last 50 successful deployments of each environment are kept. A custom domain is mapped to the environment rather than to a deployment, so it follows promotions and rollbacks.

## Build settings

Settings such as the install command, build command and output directory are stored with the app and can also be kept in `amplify.jsonc` next to your code:

```jsonc
{
  "name": "my-app",
  "deploy": {
    "install": "npm ci",
    "build": "npm run build",
    "output_directory": "dist"
  }
}
```

A value in the file **overrides** the stored setting when you deploy, which keeps build behavior under version control. If a changed setting seems to have no effect, look for the same key in the file.

## Deploying from Git

Connect a repository on **GitHub (github.com) or GitLab (gitlab.com)** and Amplify deploys when you push. Other hosts such as Bitbucket cannot be connected; you then deploy from your machine or script with the CLI.

After you connect:

| Environment | Branches | Deploys on |
| --- | --- | --- |
| `production` | The production branch, such as `main` | Push |
| `preview` | Every other branch | Push and pull request |

Each environment has branch patterns (such as `main`, `release/*`, `*` or `!main`) and switches for push, pull request and fork pull request events. A custom environment created with a tracked branch deploys on push only until you change it.

```bash
aws amplifygen3 env edit --env staging \
  --git-branch main --git-branch 'release/*' --deploy-on-push enable
```

The patterns you pass **replace** the list; they are not added to it.

With both push and pull request deployments on, a commit to a branch with an open pull request can build twice, so disable one. To push without deploying, put a marker such as `[skip ci]` in the commit message.

## Pull request previews and forks

When an environment tracks a pull request's source branch **and** has pull request deployments enabled, Amplify builds the pull request, comments on it and adds a preview URL. New commits repeat the process, and the preview URL stops serving when the pull request is closed or merged.

A **fork** is different, because its code comes from someone you may not trust, and the build would run with your environment's role, variables and secrets. A fork pull request therefore never builds by itself: each commit waits until you authorize it.

Check the default, though. When you connect a repository to an app **without a backend**, fork pull request deployments are already **enabled** on `preview`. If you do not accept outside contributions, turn them off with `--deploy-on-fork-pull-request disable`. On other environments they are off, and enabling them takes both the pull request setting and the fork setting.

```bash
aws amplifygen3 deployment authorize <commit-hash> --env preview
```

Review the commit, including build scripts and dependency files, before you authorize it. Apps that have a backend never deploy fork pull requests.

## Configuration per environment

A variable belongs to one environment, so the same name can point to a sandbox in `preview` and to the live service in `production`:

```bash
aws amplifygen3 var set PAYMENTS_API_URL https://sandbox.payments.example.com
aws amplifygen3 var set PAYMENTS_API_URL https://payments.example.com --env production
```

Commands without `--env` apply to `preview`. A change takes effect only on the **next deployment**.

Sensitive values should be **secrets**: `var set NAME --secret` stores a value that cannot be read back, and it reads the value from a prompt or standard input so that it stays out of shell history. Repeat `--secret` when you change it, or it becomes a readable plain variable.

Server code reads both through `process.env`. Browser code gets a value only if your framework puts it into the bundle, for example with a `NEXT_PUBLIC_` prefix, and everything in the bundle is public. Never give a secret such a name. All names and values in one environment together can total 4 KB.

For local development, `aws amplifygen3 var download` writes an environment's variables to a `.env` file, including those that integrations provide, but writes every secret with an empty value. Keep that file out of version control.

Integrations are the other way to configure an environment. Connecting an AWS resource such as an S3 bucket exposes its connection details as variables, and access comes from the environment's IAM role, so no credentials are stored in the variables. Removing the integration removes only the connection, not the resource.

## Backends and branches

An app can have one backend: a PostgreSQL database, sign-in and a data API. The first CLI deployment creates it; a Git push does not. Each environment keeps its data in **backend branches**, each a separate database with its own users:

- `production` deployments use the `production` branch.
- In other environments, CLI deployments share a branch named `source-upload`, while Git pushes and pull requests use a branch named after the Git branch.

A new branch starts empty apart from what your migrations create, and closing a pull request does not delete it. Developers who need separate databases without Git each need their own environment.

## Restricting who can see a site

**Access control** puts a sign-in in front of an environment's deployments, using IAM Identity Center or an OpenID Connect provider. It is switched on per environment, with a scope of `all` deployments or only the `non-active` ones, which keeps old deployment URLs private while the live site stays public.

It protects the website only, **not the backend**, which is secured by its own database rules. An automated test cannot reach a gated URL, so run tests against a deployment that the scope leaves public or an environment without access control.

## How the exam asks about this

- *Each branch or pull request needs its own running version to review.* Amplify branch deployments and previews, with no pipeline to build.
- *Test and production must use different endpoints without code changes.* A variable per environment, followed by a deployment.
- *A variable was changed but the site still uses the old value.* Deploy again.
- *A secret must not be visible in the browser or console.* A secret variable read by server code only.
- *A bad release must be reverted quickly.* Make an earlier deployment active; no rebuild from old source is needed.
- *Traps.* Passing a new branch pattern replaces the old ones. Access control does not secure backend data. A public-prefix variable is not secret, whatever its contents.

## Recap

- Apps hold environments; environments have their own config, role and URL.
- Deployments are immutable, so rollback means activating an earlier one.
- Git pushes and pull requests deploy by branch pattern; fork commits need authorization.
- Variables and secrets apply at the next deployment.
- Access control gates the site, not the backend.

## Sources

- [Getting started](https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html)
- [Core concepts](https://docs.aws.amazon.com/amplify/latest/userguide/getting-started-core-concepts.html)
- [Configure build settings](https://docs.aws.amazon.com/amplify/latest/userguide/build-settings.html)
- [Use environments for your apps](https://docs.aws.amazon.com/amplify/latest/userguide/multi-environments.html)
- [Set up continuous deployment from Git](https://docs.aws.amazon.com/amplify/latest/userguide/continuous-deployment.html)
- [Pull requests](https://docs.aws.amazon.com/amplify/latest/userguide/pr-previews.html)
- [Environment variables](https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html)
- [Manage secrets](https://docs.aws.amazon.com/amplify/latest/userguide/environment-secrets.html)
- [Access control](https://docs.aws.amazon.com/amplify/latest/userguide/access-control.html)

## What you configure

With Elastic Beanstalk you hand over application code and Beanstalk creates and runs the environment around it: instances, an Auto Scaling group, a load balancer and so on. You shape that environment through **configuration options**, grouped into **namespaces**. For example, `aws:autoscaling:asg` holds the Auto Scaling group settings, and `aws:elasticbeanstalk:application:environment` holds your application's environment variables.

This lesson is about **Beanstalk Standard** environments, the ones that run on EC2 instances. The Beanstalk Cluster mode, which runs containers, uses different namespaces and does not use configuration files.

## Four places an option can come from

The same option can be set in several places. When an environment is created, Beanstalk picks by a fixed order, highest first:

| Rank | Source | How it gets there |
| --- | --- | --- |
| 1 | Direct settings | Console, EB CLI, AWS CLI or SDK |
| 2 | Saved configuration | A template you apply |
| 3 | `.ebextensions` files | Inside the source bundle |
| 4 | Default values | Built into Beanstalk |

The reason most "my setting is ignored" scenarios happen is that a setting higher in the table is winning. On a running environment, direct settings still beat the files. But later operations can change what is set on the environment: applying a saved configuration to it, or deploying an `env.yaml` manifest (described below), which replaces direct settings.

Suppose you create an environment with a minimum of 5 instances in the console, and the source bundle holds a configuration file that says 2. The environment has 5. If you then **remove** the option from the environment's own configuration, the file's value, 2, applies. If you also remove the file and redeploy, the default, 1, applies.

A setting from a higher source is stored as part of the environment's configuration and can be removed with the AWS CLI or EB CLI. A setting in a file cannot be removed that way: you edit the file and deploy a new application version.

One more catch. The console and the EB CLI add **recommended values** for some options when they create an environment, such as the instance type, the deployment policy (console) or the batch size. These are set at the API level, so they **override your configuration files and saved configurations** even though you never typed them. If a file is meant to control such an option, remove the recommended value from the environment.

When a value will not change the way you expect, work down the table: check what is set on the environment itself, then any saved configuration that was applied, and only then the files. Deploying the same file again changes nothing while a higher source still holds the option.

## Configuration files: `.ebextensions`

To keep configuration with the code, add files to a folder named `.ebextensions` at the root of the source bundle. Files are YAML or JSON, must end in `.config`, and run in **alphabetical order**.

```yaml
# .ebextensions/01-env.config
option_settings:
  aws:autoscaling:asg:
    MinSize: 2
  aws:elasticbeanstalk:application:environment:
    API_ENDPOINT: www.example.com/api
```

`option_settings` can be written as above or as a list of `namespace`, `option_name` and `value` entries. In the list form, an entry without a namespace goes to `aws:elasticbeanstalk:application:environment`.

The files can do more than set options:

- `Resources` adds or customizes AWS resources, using anything CloudFormation supports;
- `packages`, `files`, `commands`, `container_commands`, `services` and similar sections set up the operating system of every instance that is launched.

Use each key once per file: a repeated `option_settings` block causes one of the two to be dropped. And test on a fresh environment with the default application, because a badly formed file can make a new environment fail to launch with no way to recover it.

A value can also come from a resource that the file creates, through a CloudFormation function:

```yaml
Resources:
  NotificationTopic:
    Type: AWS::SNS::Topic

option_settings:
  aws:elasticbeanstalk:application:environment:
    NOTIFICATION_TOPIC: '`{"Ref" : "NotificationTopic"}`'
```

## Environment variables and secrets

**Environment properties** are environment variables that let the same code run in development, staging and production with different endpoints and debug settings. Read them the usual way for your language, such as `os.environ["API_ENDPOINT"]` in Python or `process.env.API_ENDPOINT` in Node.js. You will not see them by connecting to an instance and running `env`. On Tomcat, variables stored as secrets (below) can be read only with `System.getenv`, not `System.getProperty`.

Limits and habits:

- all properties together may not exceed **4,096 bytes**;
- keys that differ only by case are the same property;
- stick to names matching `[A-Z_][A-Z0-9_]*` to work on every platform;
- when you add a database to the environment, Beanstalk sets variables such as `RDS_HOSTNAME` for you.

For secrets, do not use plain text. The `aws:elasticbeanstalk:application:environmentsecrets` namespace takes the **ARN** of a Secrets Manager secret or a Parameter Store parameter, and Beanstalk puts the value in the variable.

```yaml
option_settings:
  aws:elasticbeanstalk:application:environmentsecrets:
    DB_SECRET: arn:aws:secretsmanager:us-east-1:111122223333:secret:orders-db-AbCd12
```

The instances' IAM permissions must allow them to fetch the values. This needs a platform version released on or after March 26, 2025. Versions from January 13, 2026 also allow appending `:key` to a secret ARN to take one top-level JSON key. On Amazon Linux 2 platforms, other than the Docker ones, a secret value that spans several lines fails the deployment.

The catch is **when** the values are read: only as an instance bootstraps. After a rotation, running instances keep the old value until you run `UpdateEnvironment` or `RestartAppServer`. An instance added by scaling in the meantime gets the new one. So for a while, instances can disagree, and the application must work with either value. A database credential rotation is the typical case.

## Saved configurations and the environment manifest

A **saved configuration** is a YAML template stored in S3 that holds the platform version, tier, option settings and tags. Save one from a working environment, then apply it to a new environment, or back to the same one to restore it. It contains what was set through the console or API, **not** what `.ebextensions` files set, because those travel with the code. The EB CLI command `eb config get` downloads one.

An **environment manifest**, `env.yaml`, sits at the root of the source bundle. It can set the environment name, platform (solution stack), option settings, tags and **links** to other environments. A link stores the other environment's address in a variable: the CNAME of a web environment, or the queue name of a worker environment.

Two rules decide whether it does anything:

- Beanstalk reads it only when the application version is created with **preprocessing** (`--process` in the AWS CLI; the EB CLI turns it on when it finds the file in the current directory).
- Deployed to an existing environment, the manifest **replaces** the environment's configuration. Direct settings that it does not mention revert to their defaults, so start from a full export (`eb config save`). Settings in `.ebextensions` still apply. For example, a single-instance environment becomes load balanced if the manifest leaves out `EnvironmentType`, and an environment in a VPC rejects a manifest without its VPC settings.

## How the exam asks

- *A setting in `.ebextensions` has no effect.* A direct setting, saved configuration or recommended value overrides it. Remove that value.
- *Keep configuration in source control with the application.* `.ebextensions`.
- *Create more environments with the same settings.* A saved configuration.
- *Database password for a Beanstalk application, not in plain text.* `environmentsecrets` with a secret or parameter ARN.
- **Trap:** expecting a rotated secret to reach running instances by itself. Refresh with `UpdateEnvironment` or `RestartAppServer`.
- **Trap:** a file without the `.config` extension, or outside `.ebextensions`.
- **Trap:** expecting a saved configuration to include what the files in the source bundle set.
- **Trap:** adding `env.yaml` to an application version without preprocessing.

## Recap

- Precedence: direct settings, saved configuration, `.ebextensions`, defaults.
- `.ebextensions`: `.config` files in YAML or JSON, alphabetical order.
- Variables share 4,096 bytes; secrets come by ARN and are read at bootstrap.
- Saved configurations live in S3; `env.yaml` lives in the source bundle and replaces configuration.

## Sources

- [Configuration options](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/command-options.html)
- [.Ebextensions](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/ebextensions.html)
- [Option settings](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/ebextensions-optionsettings.html)
- [Environment variables and software settings](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environments-cfg-softwaresettings.html)
- [Fetch secrets to environment variables](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/AWSHowTo.secrets.env-vars.html)
- [Saved configurations](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environment-configuration-savedconfig.html)
- [Environment manifest (env.yaml)](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environment-cfg-manifest.html)

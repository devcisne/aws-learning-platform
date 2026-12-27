## Task definition, task and service

Amazon ECS separates the description of an application from the copies that run.

- A **task definition** is a JSON blueprint: which images to run, how much CPU and memory, ports, settings, logging and roles.
- A **task** is one running instance of a task definition in a cluster.
- A **service** keeps a chosen number of tasks running and replaces the ones that stop.

A task definition belongs to a **family**. The first registration creates revision 1 and each later registration in that family gets the next number, such as `web:7`. To change the image, a variable or a role, you register a new revision and point the service at it. Running tasks do not change underneath you, and the previous revision is still there to go back to.

One task definition can hold several containers. They are scheduled together, so group containers that serve one purpose, such as an application and its helper, and split unrelated components into separate definitions so they can be deployed and scaled on their own.

## A task definition for Fargate

```json
{
  "family": "web",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "runtimePlatform": { "operatingSystemFamily": "LINUX", "cpuArchitecture": "X86_64" },
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::111122223333:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::111122223333:role/webTaskRole",
  "containerDefinitions": [{
    "name": "web",
    "image": "111122223333.dkr.ecr.us-east-1.amazonaws.com/web:3f9c2a1",
    "essential": true,
    "portMappings": [{ "containerPort": 8080 }],
    "environment": [{ "name": "LOG_LEVEL", "value": "info" }],
    "secrets": [{
      "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:us-east-1:111122223333:secret:web/db-AbCdEf:password::"
    }],
    "logConfiguration": {
      "logDriver": "awslogs",
      "options": {
        "awslogs-group": "/ecs/web",
        "awslogs-region": "us-east-1",
        "awslogs-stream-prefix": "web"
      }
    }
  }]
}
```

`requiresCompatibilities` asks ECS to reject the registration if something in it will not work on Fargate. The architecture must match the image: the default is `X86_64`, and `ARM64` is available for Linux tasks.

## Size and containers

On Fargate, **task-level** `cpu` and `memory` are required and must be one of the supported pairs. Memory choices depend on the CPU value.

| CPU units | vCPU | Memory |
| --- | --- | --- |
| 256 | 0.25 | 512 MiB, 1 GB or 2 GB |
| 512 | 0.5 | 1 to 4 GB |
| 1024 | 1 | 2 to 8 GB |
| 2048 | 2 | 4 to 16 GB |

Larger sizes exist. Inside the task, a container's `memory` is a hard limit: a container that tries to exceed it is killed. `memoryReservation` is a soft limit that it may exceed. The containers together must stay below the task's memory.

Other container settings that scenarios use:

- **`essential`** (default true). If an essential container stops, every container in the task is stopped. A non-essential helper can finish or fail without that. A task needs at least one essential container.
- **`command` and `entryPoint`** override what the image starts.
- **`healthCheck`** runs a command inside the container; exit code 0 means healthy. By default it runs every 30 seconds with a 5-second timeout and 3 retries. `startPeriod`, off by default, gives a slow application time to boot before failures count.
- **`dependsOn`** orders startup: `START`, `COMPLETE`, `SUCCESS` (exited with 0) or `HEALTHY`. Use `SUCCESS` for a migration container that must finish before the application starts; that container must be non-essential.

```json
"dependsOn": [{ "containerName": "migrate", "condition": "SUCCESS" }]
```

## Configuration and secrets

There are three ways to hand values to a container, and the image stays the same for every environment.

| Field | Where the value lives | Use for |
| --- | --- | --- |
| `environment` | in the task definition | ordinary settings |
| `environmentFiles` | a `.env` object in S3 | many settings at once |
| `secrets` | Secrets Manager or Parameter Store | passwords, keys, tokens |

For `environmentFiles`, variables set in `environment` win over the file, and when several files define the same name, the first one listed wins. Each line is `VARIABLE=VALUE`; quotation marks and spaces become part of the value. The agent downloads the file, so the **task execution role** needs `s3:GetObject` on the file and `s3:GetBucketLocation` on the bucket.

For `secrets`, `valueFrom` is the ARN of the secret or parameter. For Secrets Manager you can inject the whole secret or one JSON key, as the `:password::` suffix does above; the two empty positions are the version stage and version ID, and the default is the current version. Do not put credentials in `environment`, where they sit in plain text in the task definition. Note that an injected secret is still an environment variable, so the application, logs and debugging tools inside the container can see it.

The value is read **when the container starts**. Rotating the secret does not update running containers. Start new tasks, for a service with a forced new deployment:

```bash
aws ecs update-service --cluster prod --service web --force-new-deployment
```

An application that needs to pick up changes without restarting has to fetch the value itself with the SDK, using the task role. Secrets management in depth comes later.

## Logs

The `awslogs` log driver sends what the container writes to standard output and standard error to CloudWatch Logs. With a stream prefix, each stream is named `prefix/container-name/task-id`, so you can find the task that produced a line. The log group must exist unless you set `awslogs-create-group`. Then the role's policy must include `logs:CreateLogGroup`, so add it to the execution role.

Delivery is **non-blocking** by default: messages wait in a memory buffer (10 MB by default), and if the buffer fills, logs are lost but the application keeps running. In `blocking` mode, writes to stdout and stderr stall when delivery is interrupted, which can make the application unresponsive.

## Two roles, two callers

This is the distinction the exam tests most. Ask **who is making the AWS call**.

| Role | Used by | Typical permissions |
| --- | --- | --- |
| Task execution role (`executionRoleArn`) | the ECS or Fargate agent | pull from ECR (on Fargate), write logs, fetch secrets and environment files |
| Task role (`taskRoleArn`) | your code in the containers | S3, DynamoDB, SQS and whatever the application calls |

The execution role works before and around your code. The managed policy `AmazonECSTaskExecutionRolePolicy` covers ECR pulls and log delivery; access to a referenced secret or parameter (`secretsmanager:GetSecretValue`, `ssm:GetParameters`, and `kms:Decrypt` for a customer managed key) is added to it, as are the S3 permissions for environment files. Its credentials are **not available to your containers**.

An image can also come from a private registry outside AWS. Store the registry credentials in Secrets Manager, point the container's `repositoryCredentials` at that secret, and allow the execution role `secretsmanager:GetSecretValue` (plus `kms:Decrypt` if the secret uses your own KMS key).

```json
"repositoryCredentials": {
  "credentialsParameter": "arn:aws:secretsmanager:us-east-1:111122223333:secret:registry-AbCdEf"
}
```

The task role is what the AWS SDK in your container finds by itself, so the code needs no access keys. Its trust policy names `ecs-tasks.amazonaws.com`. Give each application its own role with only what it needs.

On Fargate, each task is isolated from the others. On EC2 container instances, containers are not a security boundary: they may be able to reach other tasks' credentials or the instance role. Also, for ECS on EC2 the documentation gives the ECR pull permissions to the **container instance role**, while on Fargate they go on the execution role.

## How the exam asks about this

- *"The application gets `AccessDenied` reading a table."* Task role. Adding the permission to the execution role changes nothing for your code.
- *"A Fargate task fails to start while pulling the image or retrieving a secret."* Execution role. Also check that the secret's permission was added, since pulling and logging can work without it. For an image pull on EC2 capacity, check the container instance role.
- *"No long-lived credentials in the container."* A task role, not access keys in variables or in the image.
- *"Same image in every environment."* Variables, environment files or secrets in the task definition. Building one image per environment means production runs something that was never tested.
- *"The password was rotated but the application still uses the old one."* Force a new deployment. Editing the secret again or waiting does not reach a running container.
- *"A helper must finish before the application starts."* `dependsOn` with `SUCCESS`. Marking the helper essential is the wrong turn: its exit would stop the task.

## Recap

- Task definition is the blueprint, revisions are numbered, a task runs it, a service maintains a count.
- Fargate needs task-level CPU and memory from the supported pairs.
- Execution role is for the agent; task role is for your code.
- Secrets are referenced by ARN and read at container start.
- `awslogs` is non-blocking by default and can drop logs.

## Sources

- [Task definitions](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definitions.html)
- [Task definition parameters for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html)
- [Task execution IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html)
- [Task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [Pass Secrets Manager secrets through environment variables](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)
- [Pass Systems Manager parameters through environment variables](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-ssm-paramstore.html)
- [Pass environment variables to a container](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/use-environment-file.html)
- [Send logs to CloudWatch](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using_awslogs.html)
- [Using Amazon ECR images with Amazon ECS](https://docs.aws.amazon.com/AmazonECR/latest/userguide/ECR_on_ECS.html)

## Where tasks run

A task definition says what to run; capacity says where. ECS tasks can run on **EC2 instances** that are registered to your cluster, which you choose, size, scale and patch, or on **AWS Fargate**, where you manage no servers. With Fargate you give CPU, memory, networking and IAM settings, and AWS supplies the compute. That is why "least operational overhead" for a containerized application usually points to Fargate.

Each Fargate task has its own isolation boundary: it shares no kernel, CPU, memory or network interface with another task. For workloads that need strict isolation between tasks, this is the documented choice.

Fargate comes in **platform versions**, a combination of kernel and container runtime. A new task always runs on the latest revision of its platform version, and AWS retires tasks on a revision that has a security issue. Your application has to tolerate a task being replaced.

**Fargate Spot** runs interruption-tolerant tasks on spare capacity at a discount. When AWS wants the capacity back, the task is interrupted with a two-minute warning. It suits work that can be restarted, not a task that must never stop.

## What Fargate leaves out

Because you do not own the host, some task definition parameters are not allowed, among them `privileged`, `gpu`, `placementConstraints`, `links`, `dnsServers` and `extraHosts`. The only Linux capability you can add is `SYS_PTRACE`. A scenario that needs a GPU or a privileged container therefore needs EC2 capacity.

For storage, Fargate tasks can use bind mounts on ephemeral storage, which you can enlarge with `ephemeralStorage`, Amazon EFS for persistent files, and Amazon EBS volumes for block storage.

A large image makes tasks slow to start, because it is normally downloaded completely before the container starts. On Linux platform version 1.4.0, a **Seekable OCI (SOCI)** index stored next to the image in ECR lets the container start while the rest is still downloading. AWS suggests trying it for images over 250 MiB compressed. Because it changes how long a task takes to start, you might need to adjust timeouts such as the load balancer **health check grace period** of the service.

## Task networking

Fargate requires the `awsvpc` network mode. Every task gets its own **elastic network interface** with a private IP address, in subnets and security groups that you specify. Containers in the same task reach each other over `localhost`. Containers in different tasks do not share it.

The task must be able to reach ECR to pull its image. How depends on the subnet:

| Subnet | What the task needs |
| --- | --- |
| Public | a public IP address and a route to the internet, or a NAT gateway |
| Private | a NAT gateway, or VPC endpoints for ECR and Amazon S3 |

Without a NAT gateway, a pull from ECR uses three endpoints: interface endpoints for the ECR API and the ECR Docker registry, and a gateway endpoint for Amazon S3. Creating only the ECR ones is not enough.

```json
"networkConfiguration": {
  "awsvpcConfiguration": {
    "subnets": ["subnet-0abc1234"],
    "securityGroups": ["sg-0def5678"],
    "assignPublicIp": "DISABLED"
  }
}
```

An image pull failure in a new VPC can be a missing route rather than a missing permission, so check both. On platform version 1.4.0, secret retrieval and log delivery also go through the task's interface, so a private subnet has to provide a path to those services too.

## Services

A service runs and maintains the **desired count** of tasks. It suits long-running, stateless applications. When a task fails, stops or fails a container or load balancer health check, the scheduler starts a replacement. For an unhealthy task it tries to start the replacement first and stops the old one after the new one is healthy, if `maximumPercent` leaves room for an extra task.

If tasks keep stopping before they ever reach `RUNNING`, the scheduler slows down the launch attempts and records a **service event** message. Those messages are the first thing to read when a service never reaches its count.

A task that you run on its own, outside a service, is not replaced when it stops.

## Load balancing

A load balancer spreads requests over the tasks of a service and keeps a stable address while tasks come and go.

| Load balancer | Traffic |
| --- | --- |
| Application Load Balancer | HTTP and HTTPS (layer 7), with path-based routing |
| Network Load Balancer | TCP and UDP (layer 4) |

AWS recommends the Application Load Balancer unless you need something only the others offer. Several services can share one by path. For Fargate tasks, create the target group with target type **`ip`**, not `instance`, because a task is reached through its own network interface rather than through an EC2 instance. Classic Load Balancers are not supported for Fargate.

On EC2 capacity, an Application Load Balancer also allows **dynamic host port mapping**, so that several copies of the same task can run on one instance without fighting over a port.

## Service auto scaling

Service auto scaling changes the desired count, using Application Auto Scaling.

| Policy | Behavior |
| --- | --- |
| Target tracking | keeps a metric, such as average CPU, near a target |
| Step scaling | adds or removes set amounts based on alarm breach size |
| Scheduled | changes capacity at known times |
| Predictive | learns daily or weekly patterns |

Target tracking is the easiest: you choose the number and the service does the arithmetic. ECS publishes CPU and memory metrics every minute. For workers that consume an SQS queue, what matters is how far behind they are, which CPU use does not measure; scale on a custom **backlog per task** metric. Set the minimum capacity to 0 if an idle worker service should run nothing.

Details that surprise people:

- While scaling policies are active, they can override a desired count that you set by hand.
- Cooldowns make scale-in cautious; a new scale-out need interrupts a scale-in cooldown.
- **Scale-in is turned off while a deployment is in progress**; scale-out continues.

Adding tasks is different from giving each task more CPU or memory. The first changes the count in the service; the second needs a new task definition revision.

## Services talking to each other

Services can call each other without a load balancer through **Service Connect** (short names with automatic discovery), **service discovery** (DNS names in Route 53) or **Amazon VPC Lattice** (across accounts and VPCs, at a cost).

## How the exam asks about this

- *"Run containers without managing servers or clusters of instances."* Fargate. An ECS cluster on EC2 with an Auto Scaling group still leaves you the instances to patch.
- *"The Fargate task in a private subnet cannot pull its image."* A NAT gateway, or the ECR API, ECR Docker and S3 endpoints. A public IP address does not help in a private subnet, and more permissions on the task role do not create a route.
- *"Registering targets fails behind the load balancer."* Target type `ip` for `awsvpc` tasks.
- *"Route `/orders` and `/users` to different services on one listener."* Application Load Balancer path rules. A Network Load Balancer works at layer 4 and does not see paths.
- *"A queue worker falls behind while CPU stays low."* Scale on backlog per task, not on CPU.
- *"Interruptible batch work, lowest cost."* Fargate Spot. It is the wrong answer when the stem says tasks must not be interrupted.
- *Assuming a standalone task restarts.* Only a service maintains a count.

## Recap

- Fargate: no servers, isolated tasks, some parameters unavailable.
- `awsvpc`: one interface per task, own security groups, target type `ip`.
- To pull, a public subnet needs a public IP and a route out; a private one needs NAT, or ECR and S3 endpoints.
- A service replaces failed and unhealthy tasks and reports problems in service events.
- Scale the count with Application Auto Scaling; size tasks in the task definition.

## Sources

- [AWS Fargate for Amazon ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html)
- [Task definition differences for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)
- [Task definition parameters for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html)
- [Task networking for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html)
- [Managed node groups](https://docs.aws.amazon.com/eks/latest/userguide/managed-node-groups.html) (the endpoints for private image pulls)
- [Amazon ECS services](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_services.html)
- [Use load balancing to distribute service traffic](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-load-balancing.html)
- [Service auto scaling](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html)

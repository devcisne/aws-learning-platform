## Kubernetes as a managed service

Amazon Elastic Kubernetes Service (Amazon EKS) runs Kubernetes. It is certified conformant, so applications, tools and plugins built for Kubernetes work without refactoring. That is a reason to choose it: a team already uses Kubernetes and wants to keep its manifests and tools. ECS, the subject of the earlier lessons, uses task definitions and services instead.

A cluster has two parts:

- The **control plane** (API server, the `etcd` data store and related components). EKS runs it for you, one per cluster, spread over three Availability Zones, and replaces unhealthy instances.
- The **nodes**, the machines where your containers run.

The words you need:

| Kubernetes | Meaning |
| --- | --- |
| Pod | one or more containers that run together |
| Service | the grouping of Pods that provide the same function |
| Manifest | the file that describes what to run |

A Kubernetes service is not the same thing as an ECS service: do not assume from the name that it keeps a number of copies running. You deploy containers in Pods, typically with several Pods in one service. To handle demand, the **Horizontal Pod Autoscaler** changes the number of Pods, and the **Vertical Pod Autoscaler** changes their size. A Network Load Balancer balances at layer 4 and an Application Load Balancer at layer 7, as with ECS.

## Manifests

A manifest is a YAML file that describes an object you want the cluster to create. This one runs a container once and cleans up after itself:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: hello
spec:
  template:
    spec:
      containers:
      - name: hello
        image: busybox
        command: ["/bin/sh", "-c", "echo hello"]
      restartPolicy: Never
  ttlSecondsAfterFinished: 60
```

A finished Job's Pods normally remain so that you can read their logs. `ttlSecondsAfterFinished` deletes them after the given time, which matters on Fargate, where leftover Pods keep costing money. In ECS terms, a manifest plays the role that a task definition and service settings play, though the formats are unrelated.

## Who runs the nodes

| Option | You manage |
| --- | --- |
| EKS Auto Mode | very little; EKS also manages nodes |
| Managed node groups | update timing and configuration of EC2 nodes |
| Self-managed nodes | the EC2 instances entirely |
| Fargate | no nodes at all |

**Managed node groups** create EC2 instances in an Auto Scaling group in your account and can create, update or terminate them in one operation. Updates and terminations drain nodes first, moving Pods off them. AWS builds patched versions of its optimized machine images, but **you** have to roll them out. Self-managed nodes give the most control and the most work. **Karpenter** is a node autoscaler that launches right-sized compute as load changes, and Hybrid Nodes attach your own on-premises machines.

Nodes in private subnets need a way to pull images: a NAT gateway, or VPC endpoints for the ECR API, the ECR Docker registry and Amazon S3.

A managed node group can use **Spot** capacity for interruption-tolerant Pods. Spot Instances get a two-minute notice, and Pods may get less than that, so use On-Demand capacity for applications that cannot be interrupted.

## EKS on Fargate

With Fargate, each Pod gets its own virtual machine boundary and is sized and billed individually. You say which Pods go there with a **Fargate profile** on the cluster. A Pod that matches no profile is not run on Fargate, and if nothing else can take it, it stays `Pending`.

The limits are what scenarios turn on:

- no DaemonSets (run such a helper as a sidecar container in the Pod);
- no privileged containers, `HostPort`, `HostNetwork` or GPUs;
- no Windows containers and no Arm processors, although ECS on Fargate supports both;
- private subnets only;
- Amazon EFS works, Amazon EBS volumes do not;
- load balancers must use IP targets;
- no Fargate Spot, unlike ECS.

A workload that needs any of those runs on EC2 nodes, and one cluster can use both.

## Giving Pods AWS permissions

A Pod's code calls AWS with temporary credentials from an IAM role. Do not put access keys in the image or the manifest, and do not rely on the node's role: every Pod on the node could then use whatever it allows.

The mechanism ties a role to a **Kubernetes service account**, and the Pods that use that account get the role. There are two ways to do it.

| | EKS Pod Identity | IAM roles for service accounts (IRSA) |
| --- | --- | --- |
| Setup | agent plus an association | IAM OIDC provider per cluster |
| Role trust | `pods.eks.amazonaws.com` | the cluster's OIDC provider |
| Fargate Pods | not supported | supported |

**EKS Pod Identity** is the simpler approach. You install the Pod Identity Agent once per cluster (Auto Mode already includes it) and create an association between a role, a namespace and a service account. The same role can be reused across clusters without editing its trust policy. It works only for Pods on Linux EC2 nodes in EKS.

**IRSA** uses OpenID Connect: the cluster issues a signed token for the service account, and AWS STS exchanges it for role credentials (`AssumeRoleWithWebIdentity`). You create an OIDC provider in IAM for each cluster. It is the method for Fargate Pods.

In both cases the AWS SDK picks the credentials up through its default credential chain, as long as the SDK version is new enough. Explicit keys in code or configuration would take that decision away from the role.

Two cautions. Restrict Pods' access to the EC2 instance metadata service, or they can still obtain the node role's credentials. And containers on one node share a kernel, so a service account role is not a hard security boundary between them. Pod Identity associations also take a few seconds to take effect, so create them during setup, not while handling requests.

EKS has its own access question in the other direction: letting IAM users and roles use the Kubernetes API, which combines IAM with Kubernetes role-based access control.

## How the exam asks about this

- *"The company already uses Kubernetes and wants to keep its manifests and tools."* EKS. Rewriting them as ECS task definitions is extra work the stem rules out.
- *"Run the Pods without managing any EC2 instances."* EKS on Fargate with a Fargate profile. Managed node groups still create instances that you have to keep updated.
- *"One Pod needs access to a table, with least privilege."* A role bound to its service account. Adding the permission to the node role gives it to every Pod on the node.
- *"The Pods run on Fargate and need AWS credentials."* IRSA. Pod Identity is the attractive wrong answer.
- *"Pods stay `Pending` after moving to Fargate."* Check the Fargate profile; also private subnets must be available.
- *"A monitoring agent deployed as a DaemonSet must work on Fargate."* It cannot; run it as a sidecar.

## Recap

- EKS manages the control plane; you choose how nodes are run.
- Pods hold containers; manifests describe what to run.
- Managed node groups are EC2 you still update; Fargate has no nodes.
- Fargate Pods need a matching profile and private subnets, and have no DaemonSets or EBS.
- Pod permissions come from a role on a service account: Pod Identity on EC2 nodes, IRSA also on Fargate.

## Sources

- [What is Amazon EKS?](https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html)
- [Amazon EKS architecture](https://docs.aws.amazon.com/eks/latest/userguide/eks-architecture.html)
- [Deploy workloads and add-ons](https://docs.aws.amazon.com/eks/latest/userguide/eks-workloads.html)
- [Managed node groups](https://docs.aws.amazon.com/eks/latest/userguide/managed-node-groups.html)
- [Simplify compute management with AWS Fargate](https://docs.aws.amazon.com/eks/latest/userguide/fargate.html)
- [EKS Pod Identity](https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html)
- [IAM roles for service accounts](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html)

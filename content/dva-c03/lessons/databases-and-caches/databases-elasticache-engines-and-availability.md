## What you are running

**Amazon ElastiCache** is a managed, distributed in-memory data store. AWS handles hardware provisioning, monitoring, node replacement and software patching. You make three choices that the exam cares about: the **deployment option**, the **engine**, and how much **availability** you need.

## Serverless or node-based

**ElastiCache Serverless** needs little more than a name. It creates a highly available cache quickly, scales memory, compute and network with your traffic, and gives clients a single endpoint. You pay for the data stored and the requests processed.

A **node-based cluster** is one you size: you pick the node type, the number of nodes and their Availability Zones, and pay for each node-hour whether it is used or not.

| Aspect | Serverless | Node-based |
| --- | --- | --- |
| Capacity | Automatic | You plan it; Auto Scaling optional |
| Multi-AZ | Always | Optional |
| Encryption in transit | Always (TLS) | Optional |
| Encryption at rest | Always | Optional |
| Cluster mode | Enabled only | Enabled or disabled |

Serverless is the general recommendation, especially for a new workload, spiky or unpredictable traffic, or when you do not want to run it. Node-based clusters fit predictable traffic that keeps memory well used, where they cost less, or features only they offer: durability, Global Datastore, data tiering, and control through parameter groups and node placement.

One detail catches developers: because a serverless cache uses **cluster mode**, the client library must support it. In redis-py, that means using the cluster client.

```python
import os
import redis

def connect_to_cache():
    # Connects immediately: call it where a failure can be handled, not at import.
    return redis.RedisCluster(
        host=os.environ["CACHE_ENDPOINT"], port=6379,
        ssl=True,                              # serverless requires TLS
        socket_timeout=0.2, socket_connect_timeout=0.2,
        decode_responses=True,
    )
```

A serverless cache can use a **VPC** or a public connection type. A public endpoint needs IAM authentication and TLS 1.3, and is available with Valkey 9.0 or later. A Lambda function reaching a cache in a VPC must be attached to that VPC, as the Lambda functions topic describes.

## Why the traffic shape decides the cost

Node-based clusters can use Auto Scaling, which is optional, but the AWS cost comparison sizes them for the **peak**: the most data and the most requests they must hold at once. It also keeps part of each node's memory reserved, 25% by default, so not all of the node you pay for can hold data. If the peak lasts two hours a day, you pay for that size during the other twenty-two. Serverless charges for what is actually stored and requested, so a spiky workload usually costs less there.

The reverse also holds. When traffic is steady and the data fills most of the memory, paying per node-hour can be cheaper than paying per use, and reserved nodes lower it further. The measure to watch on an existing cluster is the average of the CloudWatch metric `DatabaseMemoryUsagePercentage`.

With node-based clusters, clients in one Availability Zone that talk to nodes in another also pay data transfer charges. Serverless caches reached through a VPC endpoint have no such charge within a Region, provided the cache has a subnet in each zone where the clients run.

Operations count too. Node-based clusters make capacity planning, resizing and choosing when to apply patches your job. Serverless removes it, which is what a stem means by least operational overhead.

## Choosing an engine

The engines are **Valkey**, **Memcached** and **Redis OSS**. All are in-memory key-value stores, but they differ a lot.

| Capability | Memcached | Valkey or Redis OSS |
| --- | --- | --- |
| Data types | Simple | Strings, lists, sets, sorted sets, hashes and more |
| Multithreaded | Yes | No |
| Replication and failover | No | Yes |
| Pub/sub | No | Yes |

Choose **Memcached** for the simplest model: caching objects, using large multi-core nodes, and scaling out and in by adding and removing nodes.

Choose **Valkey or Redis OSS** when you need richer data structures, replication with automatic failover, backup and restore of node-based clusters, or publish and subscribe. Among node-based options, Memcached has no backup and restore.

Two data structures explain many scenarios:

- A **sorted set** keeps members ordered by score and reorders them as scores change, which is a **leaderboard** without sorting in your code. `ZADD` sets a score and `ZREVRANK` returns a player's rank from the top, counting from zero, so the leader is 0.
- **Pub/sub** delivers a message to whoever is subscribed to a channel at that time. The sender does not know who receives it.

```text
ZADD leaderboard 232 june
ZREVRANK leaderboard june
```

ElastiCache is also a common place for **session state**, so that any application server or function can serve any request.

You can upgrade an engine version but **not downgrade** it. Going back means deleting the cache and creating it again.

## Shards and replicas

For node-based Valkey and Redis OSS, a **shard** is a primary node plus its replicas.

- **Cluster mode disabled**: one shard with up to 5 read replicas. Reads scale by adding replicas. All data must fit on one node, so memory and write capacity grow only by moving to a larger node type.
- **Cluster mode enabled**: the data is partitioned over up to 500 shards, each with up to 5 replicas. Both capacity and **write** throughput grow by adding shards, and you can change the number of shards online.

The rule of thumb: more reads, add replicas; more writes or more data than one node holds, add shards.

## Availability and failover

**Multi-AZ** places replicas in other Availability Zones and enables **automatic failover**. If the primary fails, ElastiCache promotes the replica with the least replication lag, and writes resume, typically within seconds. An application using the **primary endpoint** needs no change, because the name is moved to the new primary. With cluster mode disabled, reads can go to the **reader endpoint**, which is updated to point at the replacement replicas. Code that reads from individual node endpoints has to be updated itself. It needs at least one replica in another zone. With cluster mode enabled, it is on by default and automatic failover cannot be disabled.

Limits to remember:

- Replication is **asynchronous**, so a failover can lose a small amount of recent data.
- With no replicas, a failed node loses its data.
- Rebooting a primary yourself does **not** trigger failover. It comes back empty, and the replicas then **clear their copies too**, so the data is lost.
- If every node fails, the data is gone and the new nodes start cold.

This is why an application should be able to rebuild a cache from its database. Node-based Valkey 9.0 and later can instead enable **durability**, which persists writes to a Multi-AZ transaction log; synchronous writes then lose no data in a failover, while asynchronous ones can lose up to 10 seconds. That makes ElastiCache usable where loss is unacceptable, but it is a setting you must choose, not the default behavior of a cache.

To check how your application behaves in a failover, use the **`TestFailover`** API (`aws elasticache test-failover`). It needs automatic failover enabled and is meant for testing, not for fixing a cluster.

Plan for the client side too: handle connection errors and use timeouts, because even a few seconds of failover produces failed requests.

## How the exam asks

- *"Unpredictable traffic, no capacity planning"*: ElastiCache Serverless.
- *"Real-time ranking of players"*: a Valkey or Redis OSS sorted set.
- *"Cache must fail over automatically"*: Valkey or Redis OSS with Multi-AZ and replicas.
- *"Simple object cache that uses multiple cores"*: Memcached.
- *"Writes exceed what one primary can handle"*: cluster mode enabled with more shards.

The traps:

- Choosing Memcached when the requirement includes replication, failover or persistence.
- Adding read replicas to solve a write bottleneck.
- Using a client without cluster support against a serverless cache.
- Assuming a failover can never lose data.
- Rebooting a primary to "test" failover.

## Recap

- Serverless scales itself; node-based gives control and costs by the node.
- Memcached is simple and multithreaded; Valkey and Redis OSS add structures, replication and failover.
- Replicas scale reads; shards scale writes and data size.
- Multi-AZ fails over in seconds, with possible loss of recent writes unless durability is configured.

## Sources

- [What is Amazon ElastiCache?](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- [Choosing between serverless and node-based clusters](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.deployment.html)
- [Comparing Valkey, Memcached, and Redis OSS](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/SelectEngine.html)
- [Common ElastiCache use cases](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/elasticache-use-cases.html)
- [Replication: cluster mode disabled vs. enabled](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Replication.Redis-RedisCluster.html)
- [Minimizing downtime with Multi-AZ](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/AutoFailover.html)

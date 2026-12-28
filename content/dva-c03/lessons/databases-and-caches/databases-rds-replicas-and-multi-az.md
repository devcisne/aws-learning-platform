## Two different problems

A single RDS database instance can fail you in two ways. It can become **unavailable**, because the instance or its Availability Zone has a problem. Or it can become **too busy**, because more work arrives than its instance class can handle. RDS has different features for each, and many exam questions are built on mixing them up.

- **Multi-AZ** deployments are about availability: there is a second copy ready to take over.
- **Read replicas** are about read capacity: there are extra copies that answer queries.

One deployment option, the Multi-AZ DB cluster, does some of both.

## Read replicas

A **read replica** is a read-only copy of a DB instance. RDS creates it from a snapshot of the source and then keeps it up to date with the engine's own **asynchronous** replication. Your application can send queries to it, which takes that load off the primary. Writes still go to the primary.

Asynchronous is the important word. The primary does not wait for the replica before confirming a write, so a replica can be **behind**. A user who saves a form and is immediately shown data from a replica may see the old values. Send reads that must reflect a just-made write to the primary, and send reads that tolerate some delay, such as reports and browsing, to replicas.

A replica has its own connection details, so **your application must do the routing**. Creating one changes nothing until code connects to it.

```python
# Sketch: primary and replica are database clients for the two endpoints.
def place_order(order):
    primary.insert_order(order)          # writes always go to the primary

def get_order_just_placed(order_id):
    return primary.get_order(order_id)   # must see the write just made

def monthly_sales_report(month):
    return replica.sales_for(month)      # a short delay is acceptable
```

Other behaviors worth knowing:

- You create replicas yourself. RDS does **not** add or remove them automatically as read demand changes.
- Each replica is billed like a DB instance of its class. Replication traffic to a replica in the same Region is not charged.
- A replica can be in **another Region**, to serve readers there or for disaster recovery.
- A replica can be **promoted** to a standalone instance that accepts writes, one way to recover if the primary fails.
- If you delete a source instance without deleting its same-Region replicas, they are promoted to standalone instances.

Read replicas also help when the source cannot serve reads, for example during maintenance, though the data there may then be stale.

Some engines differ. Replicas for Db2 and Oracle can run in standby or mounted modes that accept no user connections, so they cannot serve reads. Only some engines, such as MariaDB and MySQL, let you create a replica of a replica.

## Multi-AZ DB instance deployments

With a **Multi-AZ DB instance deployment**, RDS keeps one **synchronous standby** in a different Availability Zone. Because replication is synchronous, the standby is current, and RDS can fail over to it when the primary or its Availability Zone has a problem. It also reduces the latency spikes that system backups cause and can improve availability during planned maintenance.

Two consequences follow from that design.

**The standby serves no traffic.** You cannot send reads to it. A Multi-AZ DB instance deployment is not a way to scale.

**Writes can be slower.** Each write and commit has to be replicated to the other zone synchronously, so latency can be higher than with a single-zone instance.

You turn it on when you create an instance, or by modifying an existing one. A deployment can use both features at once: a standby kept synchronously for failover, plus read replicas updated asynchronously for reads.

## Multi-AZ DB cluster deployments

A **Multi-AZ DB cluster deployment** has one **writer** and two **reader** instances in three Availability Zones. The readers serve read traffic **and** are the automatic failover targets.

Replication is **semisynchronous**: a commit needs acknowledgment from at least one reader, not proof that both have applied it. That gives lower write latency than a Multi-AZ DB instance deployment, while readers can still lag. Lag affects more than freshness. A failover has to apply outstanding changes on a reader before promoting it, so a large lag lengthens failover. In MySQL clusters both readers must apply their pending transactions before one is promoted; in PostgreSQL clusters only the reader with the least lag has to. The CloudWatch `ReplicaLag` metric shows it.

Lag grows when the readers cannot apply changes as fast as the writer produces them: heavy batch updates, large transactions, or slow queries competing for resources on a reader.

Availability of this option depends on engine version, Region and instance class. It is also **not** an Aurora DB cluster.

For read traffic, clusters have a **reader endpoint** that balances read-only connections across reader instances, and a cluster endpoint for read and write connections.

## Working through a scenario

An online shop runs on one RDS for MySQL instance. During sales the database CPU is high, mostly from product browsing and an hourly revenue report, and last month an Availability Zone problem took the shop offline.

There are two separate needs, so expect two changes. Turning on Multi-AZ answers the outage: the standby is kept current and can take over. It does nothing for the CPU, because the standby runs no queries. Adding a read replica, and sending the report and the browsing queries to it, answers the load. The order page that shows a customer the purchase they just made stays on the primary, because the replica may not have it yet.

A Multi-AZ DB cluster could meet both needs with one deployment, if the engine version, Region and instance class support it. The application still has to send its reads to the reader endpoint.

Notice what neither option changes: a sale that multiplies the number of **orders** puts more load on the single writer. No number of replicas helps with that.

## Choosing between them

| Feature | Serves reads | Replication |
| --- | --- | --- |
| Read replica | Yes (see engine notes) | Asynchronous |
| Multi-AZ instance standby | No | Synchronous |
| Multi-AZ cluster readers | Yes | Semisynchronous |

Read the requirement carefully:

- "Survive an Availability Zone failure automatically" is Multi-AZ.
- "Reports are slowing down the production database" is a read replica.
- "Both of the above, with readers that are also failover targets" is a Multi-AZ DB cluster.
- "The same expensive query runs thousands of times" may be better served by a cache, which avoids running the query at all. Caching has its own lesson.
- "Writes are saturating the database" is solved by none of the replica options alone, since every write still goes to one writer. A larger instance class raises the writer's capacity.

Failover also has a client side. Existing connections are disrupted, and applications have to reconnect and can be held up by cached DNS answers. RDS Proxy, the subject of the next lesson, softens this.

## How the exam asks

- *"Offload read-heavy reporting from the primary"*: create a read replica and point the reporting tool at it.
- *"High availability with automatic failover"*: enable Multi-AZ.
- *"A user does not see a change they just made"*: the read went to a lagging replica; read from the writer.
- *"Disaster recovery in a second Region"*: a cross-Region read replica that you can promote.

The traps:

- Sending reads to the standby of a Multi-AZ DB instance deployment. It accepts none.
- Expecting RDS to add read replicas when traffic rises.
- Creating a replica and not changing the application's connection settings for reads.
- Treating a replica as always current.
- Calling a Multi-AZ DB cluster "Aurora".

## Recap

- Multi-AZ is for availability; read replicas are for read scaling.
- Replicas are asynchronous, manual to add, and need application routing.
- A Multi-AZ instance standby is synchronous, unreadable and can add write latency.
- A Multi-AZ cluster has two readable readers that are also failover targets.
- Read your own writes from the writer.

## Sources

- [Working with DB instance read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Configuring and managing a Multi-AZ deployment](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Multi-AZ DB instance deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html)
- [Multi-AZ DB cluster deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [RDS Proxy concepts and terminology](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html)

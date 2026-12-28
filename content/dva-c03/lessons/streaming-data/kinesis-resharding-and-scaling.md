## What resharding is

Capacity in a data stream comes from its shards, so changing capacity means changing the set of shards. That is **resharding**, and there are two basic operations:

- A **split** divides one shard into two. Capacity and cost go up.
- A **merge** combines two shards into one. Capacity and cost go down.

The shards you act on are the **parents** and the results are the **children**. Each operation is pairwise: you cannot split one shard into three or merge three at once. You can also reshard with the `UpdateShardCount` API, where you work with the stream's shard count instead of picking individual shards. You can reshard while producers and consumers keep running.

Splits, merges and `UpdateShardCount` all apply to provisioned streams only. In On-demand mode Kinesis manages the shards itself: when traffic into a shard passes 500 KB per second, it splits the shard within 15 minutes, dividing the hash range evenly.

Resharding is usually done by a separate administrative application that watches metrics, not by the producers or consumers. It needs broader IAM permissions than they do, and they should not have the resharding actions.

## Splitting a shard

Recall that each shard owns a contiguous range of hash key values, and that the partition key's MD5 hash decides where a record goes. To split a shard you name the hash value where the second child begins. That value and everything above it go to one child, and everything below goes to the other.

Halfway is the usual choice. For a one-shard stream, whose shard covers the whole 128-bit range, the midpoint is 2 to the power of 127:

```bash
aws kinesis split-shard \
  --stream-name orders \
  --shard-to-split shardId-000000000000 \
  --new-starting-hash-key 170141183460469231731687303715884105728
```

You do not have to split evenly. If the busy keys cluster in one part of the range, you can give that part its own child. That is the advantage of provisioned mode for uneven traffic: On-demand splits evenly and does not isolate the hash values that are causing the load.

## Merging shards

Only **adjacent** shards can be merged: together their hash ranges must form one unbroken range. A shard covering 276 to 381 can merge with one covering 382 to 454, but not with one covering 455 to 560 if another shard sits between them.

```bash
aws kinesis merge-shards \
  --stream-name orders \
  --shard-to-merge shardId-000000000001 \
  --adjacent-shard-to-merge shardId-000000000002
```

Only open shards are candidates. An open shard has no ending sequence number.

## Deciding which shards to change

Splitting every shard doubles capacity, which is often more than you need and costs accordingly. Look for **hot** shards, receiving far more than expected, and **cold** shards, receiving far less. Split the hot ones and merge cold neighbors.

CloudWatch metrics give part of the picture. You can also collect your own: log the shard ID that each put returns, together with the MD5 hash of the partition key, and you know which keys and hash values carry the load.

Remember the limit from the first lesson. A split **can** separate different keys, if their hashes fall on different sides of the dividing value. All records with one key share one hash, so a single hot key stays in one child, and only a different partition key design helps.

## What happens to the parent shards

After a reshard, new records are routed to the children. Records already written **stay in the parent**; nothing is copied. The parent passes through three states:

| State | Writes | Reads |
|---|---|---|
| `OPEN` | Yes | Yes |
| `CLOSED` (after the reshard) | No | Yes |
| `EXPIRED` (retention has passed) | No | No |

Nothing is lost by resharding: the parent's records remain readable for the retention period. After calling a split or merge, wait for the stream status to return to `ACTIVE` before the next step. Producers and consumers keep running meanwhile.

## Keeping order across a reshard

This is where order can break. Say account 42 had records in a parent shard, and after a split its new records go to a child. A consumer that starts reading the child before finishing the parent may process a newer event before an older one.

The rule: **read the parent to the end first, then its children.** With the API, you know you have reached the end of a closed shard when `GetRecords` returns no next shard iterator. The response also lists the child shards.

- After a split, both children name the same parent.
- After a merge, the child names two parents, `parentShardId` and `adjacentParentShardId`. Finish **both** before reading the child.

If you use the KCL, you do not write this ordering logic, though your record processor still has to checkpoint, including when its shard ends. It discovers the new shards, adds them to the lease table, processes the data in the old shards first and then moves on, so order per partition key is preserved. The KCL adapts to resharding but never starts one.

Lambda consumers are also reading shard by shard, so the shard count affects their concurrency; the options for that are in "Kinesis and DynamoDB streams".

## Scaling the consumer with the stream

With the KCL, each shard is processed by exactly one worker, and one worker can handle many shards. So parallelism across a KCL fleet is capped by the number of open shards. With four shards:

- One instance runs one worker with four record processors, in parallel in the same process.
- Add a second instance and the leases rebalance to two each.
- A fifth or later instance has no shard to take. Beyond the shard count, extra instances only serve as standby.

When a consumer is too slow, there are three levers, and the choice depends on what is saturated:

1. **A larger instance**, when record processors are short of CPU or memory.
2. **More instances**, up to the number of open shards.
3. **More shards**, when you need more parallelism than the current shard count allows.

An Auto Scaling group can add instances as load rises; configure them to start the consumer application at boot. Because a split adds record processors, resharding upward also increases the load on the existing instances.

Check the code before adding capacity. If processing time grows without the traffic growing, look for blocking calls on the processing path. And if the delay comes from a downstream system that is failing, the fix belongs there, not in the shard count.

## How the exam asks

- *"One shard is throttled, the rest are idle"* on a provisioned stream: split that shard, if the load comes from several keys. Trap: splitting does nothing for a single key.
- *"Traffic has dropped and the cost must too"*: merge adjacent shards. Trap: merging any two shards regardless of their hash ranges.
- *"Events are processed out of order after scaling"* in a custom consumer: finish the parent shards before reading the children. Trap: starting a reader on every new shard immediately.
- *"Added consumer instances stay idle"* with the KCL: there are not enough shards. Trap: adding still more instances.
- *"Is data lost when shards are merged?"*: no, the closed parents remain readable until retention expires.
- Trap: expecting the KCL to reshard the stream when the load rises. It only reacts.

## Recap

- Split adds capacity, merge removes it; both are pairwise, and `UpdateShardCount` sets a target.
- Merge only adjacent hash ranges.
- Parent shards close but keep their records until retention expires.
- Read parents before children to keep order; the KCL does this for you.
- KCL workers beyond the number of shards add no throughput.

## Sources

- [Reshard a stream](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-resharding.html)
- [Decide on a strategy for resharding](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-resharding-strategies.html)
- [Split a shard](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-resharding-split.html)
- [Merge two shards](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-resharding-merge.html)
- [Complete the resharding action](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-after-resharding.html)
- [Use resharding, scaling, and parallel processing](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-scaling.html)
- [Develop shared-throughput consumers with the AWS SDK for Java](https://docs.aws.amazon.com/streams/latest/dev/developing-consumers-with-sdk.html)
- [Choose the right mode to stream in](https://docs.aws.amazon.com/streams/latest/dev/how-do-i-size-a-stream.html)
- [Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- [Troubleshoot Kinesis Data Streams consumers](https://docs.aws.amazon.com/streams/latest/dev/troubleshooting-consumers.html)

## A cache your code controls

**Amazon ElastiCache** is an in-memory key-value store that sits between your application and its data store. Your code asks the cache first and goes to the database only when it has to. Unlike an edge cache that stores HTTP responses, you decide what a key is, what is stored under it, when it is written and how long it lives.

It pays off when the same data is read again and again, changes rarely, or is expensive to produce: a multi-table join, an aggregation, a lookup without an index. Serving those from memory lowers latency and takes read load off the database, which helps most under high concurrency.

It is the wrong tool when a read must be **strongly consistent**, or when a transaction must read its own writes. A cache is a second copy, and a second copy can lag.

## Lazy loading

**Lazy loading** fills the cache only when something is asked for:

1. The application asks the cache.
2. **Hit:** the value is there and has not expired, so it is returned.
3. **Miss:** the cache returns nothing. The application queries the database, writes the result to the cache and returns it.

Its strengths follow from being demand driven. Only data that someone requested takes up memory. And a failed node that is replaced by an empty one is not fatal: requests miss, go to the database and refill it, at the price of higher latency for a while.

Its weaknesses:

- **Miss penalty.** A miss costs three trips: to the cache, to the database, and back to the cache.
- **Stale data.** The cache is written only on a miss, so a change made in the database is not seen while the old entry lives.

## Write-through

**Write-through** updates the cache whenever the database is written. Readers find current data, and the extra step is paid on writes, where users generally tolerate delay better than on reads.

Its weaknesses mirror the first strategy's strengths:

- **Missing data.** A new node, after a failure or a scale-out, is empty until items are written again.
- **Churn.** Much of what is written is never read, and it occupies memory anyway.

The two combine naturally: write-through keeps changed items current, and lazy loading fills whatever is missing.

| | Lazy loading | Write-through |
| --- | --- | --- |
| Written when | A read misses | The database is written |
| Staleness | Until expiry | Low |
| Empty node | Refills on demand | Gaps until rewritten |

## Add a TTL

A **time to live** is a number of seconds after which a key expires. Reading an expired key behaves like a miss, so the application reloads it from the database. A TTL bounds how old a value can become, and it lets unread data drop out, which gives much of the benefit of both strategies. It does not guarantee freshness within the window.

Choose it from the business: how wrong may this value be, and for how long? A product description can live for minutes or hours; a value that must never be old should not be cached.

## Putting it together

This sketch assumes `cache` is a Valkey or Redis OSS client, `CacheError` its exception, and the `db_` functions your data access.

```python
import json

TTL_SECONDS = 300

def cache_put(key, value):
    try:
        cache.set(key, json.dumps(value), ex=TTL_SECONDS)
    except CacheError:
        log.warning("cache write failed for %s", key)

def get_product(product_id):
    key = f"product:{product_id}"
    try:
        cached = cache.get(key)
        if cached is not None:
            return json.loads(cached)
    except CacheError:
        log.warning("cache read failed for %s", key)
    product = db_get_product(product_id)
    if product is not None:
        cache_put(key, product)
    return product

def update_product(product_id, changes):
    product = db_update_product(product_id, changes)   # the database is the truth
    cache_put(f"product:{product_id}", product)
    return product
```

A cache failure makes a read slower, not broken, and it does not undo a database write.

Look at what can still go wrong, because write-through is often described as keeping the cache never stale. That holds only while both writes succeed and arrive in order. If the cache write fails, the old entry stays. A reader that loaded the old row just before an update can store it just after. Two concurrent writers can reach the cache in the opposite order to the database. In each case the TTL is what ends the error, which is why every write sets one. If no staleness is acceptable, read from the database.

## Caching query results without rewriting data access

For Java applications using JDBC against PostgreSQL, MySQL or MariaDB, the **Remote Query Cache Plugin** of the AWS Advanced JDBC Wrapper does the lazy-loading steps for you. You mark the queries to cache with a comment hint:

```sql
/* CACHE_PARAM(ttl=300s) */ SELECT name, price FROM products WHERE category = 'audio'
```

A hit returns the cached result set; a miss runs the query and stores the result. It needs a Valkey or Redis OSS cache, serverless or node-based, and requires few code changes. Note that it is a TTL cache: a change in the database appears after the entry expires.

## Deployment options

| | Serverless | Node-based |
| --- | --- | --- |
| Capacity | Scales automatically | You choose node type and count |
| Price | Data stored and requests | Per node-hour, used or not |
| Availability Zones | Always three | Single-AZ or Multi-AZ |

AWS recommends **serverless** for most workloads: new ones, spiky or unpredictable traffic, and teams that do not want capacity planning. Encryption in transit (TLS) and at rest are always on there (both are optional on node-based clusters), and clients connect to a single endpoint. With Valkey or Redis OSS, the client must support cluster mode.

Choose **node-based** clusters when traffic is predictable and nodes stay well filled (where they can cost less), or when you need something only they offer: Global Datastore, data tiering, durability or control over parameters and placement. You pay for the provisioned nodes, used or not; scaling them is manual, with optional Auto Scaling.

A Lambda function normally has to be attached to your VPC to reach a private cache, as the Lambda topic explains. Serverless caches on Valkey 9.0 and later can also offer public endpoints; node-based clusters do not.

## Engines

ElastiCache supports **Valkey**, **Redis OSS** and **Memcached**.

- **Memcached** is the simplest model: plain values, multithreaded nodes, and adding or removing nodes as demand changes. Node-based Memcached clusters have no replication or automatic failover. (Serverless caches, Memcached included, always span three Availability Zones.)
- **Valkey and Redis OSS** add replication with failover, rich types such as sorted sets (a natural fit for leaderboards), and publish/subscribe.

To improve **read** performance, you can read from replicas.

## Which cache

| Need | Cache |
| --- | --- |
| HTTP responses close to viewers | CloudFront |
| REST API responses per stage | API Gateway cache |
| DynamoDB reads with little code change | DAX |
| Query results, computed values, any database | ElastiCache |

## How the exam asks

- *"Only cache data that is actually requested"* or *"survive the loss of a node."* Lazy loading.
- *"Data in the cache must be current after updates."* Write-through, usually with a TTL.
- *"Stale entries and unused data are filling the cache."* Add a TTL.
- *"Repeated expensive SQL queries, minimal code change (Java)."* The query cache plugin.
- *"Unpredictable traffic, least operational overhead."* ElastiCache Serverless.
- *"Failover and sorted leaderboards."* Valkey or Redis OSS, not Memcached.

Traps:

- DAX for a relational database. It serves DynamoDB.
- Write-through alone after adding nodes: the new nodes are empty until something is written.
- Lazy loading alone when readers must see updates promptly.
- Caching data that requires strong consistency.

## Recap

- Lazy loading: load on miss; only requested data; can be stale.
- Write-through: write with the database; fresher; empty nodes and churn.
- TTL on every entry bounds staleness and clears unused data.
- Treat cache errors as misses; concurrent writes can still leave old values.
- Serverless for most workloads; node-based for steady, well-filled or special needs.

## Sources

- [Caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)
- [Caching database query results](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/caching-database-query-results.html)
- [Choosing between deployment options](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.deployment.html)
- [Comparing Valkey, Memcached and Redis OSS clusters](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/SelectEngine.html)
